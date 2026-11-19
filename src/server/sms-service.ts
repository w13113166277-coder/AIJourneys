import "server-only";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { getAlismsConfig, type SmsTemplateKey } from "@/server/settings-repo";
import { chinaDayStartIso } from "@/lib/date";

/** 短信场景（登录/注册/找回密码/修改密码），对应阿里云 4 个模板 */
export type SmsScenario = SmsTemplateKey;
export const SMS_SCENARIOS: readonly SmsScenario[] = ["login", "register", "forgot", "change"];

/**
 * 阿里云短信验证码服务（短信服务 dysmsapi 2017-05-25，POP RPC 风格）
 * - SendSms：发送验证码短信（签名 HMAC-SHA1，AccessKey 只存服务端 app_settings）
 * - 校验：本地比对 sms_codes 表中存储的验证码（短信服务无服务端二次确认接口）
 * 安全：60s 重发间隔 / 单号每日上限 / 5 分钟有效期 / 单码最多 5 次尝试 / 一次性消费
 * 降级：配置不完整且非生产环境，或显式 SMS_MOCK=true 时走模拟验证码（响应带 dev_code，仅调试）
 */

const DYSMS_ENDPOINT = "https://dysmsapi.aliyuncs.com/";
const DYSMS_REGION = "cn-hangzhou";
const API_VERSION = "2017-05-25";
const CODE_LENGTH = 6;
const CODE_TTL_SECONDS = 300; // 5 分钟
const RESEND_INTERVAL_SECONDS = 60;
const DAILY_LIMIT = 10;
const MAX_ATTEMPTS = 5;

export class SmsError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

export function isValidPhone(phone: string): boolean {
  return /^1\d{10}$/.test(phone);
}

/** 是否走模拟验证码路径（真实短信不可用时） */
export async function isSmsMock(): Promise<boolean> {
  if ((process.env.SMS_MOCK ?? "").trim().toLowerCase() === "true") return true;
  const cfg = await getAlismsConfig();
  const configured = Boolean(cfg.accessKeyId && cfg.accessKeySecret && cfg.signName && (cfg.templates.login || cfg.templates.register));
  if (configured) return false;
  return (process.env.COZE_PROJECT_ENV ?? "DEV") !== "PROD";
}

export async function isSmsConfigured(): Promise<boolean> {
  const cfg = await getAlismsConfig();
  return Boolean(cfg.accessKeyId && cfg.accessKeySecret && cfg.signName && (cfg.templates.login || cfg.templates.register));
}

/** 按场景取模板 Code（未配置返回 null） */
export async function getSmsTemplate(scenario: SmsScenario): Promise<string | null> {
  const cfg = await getAlismsConfig();
  return cfg.templates[scenario];
}

// ---------- POP RPC 签名 ----------

function percentEncode(str: string): string {
  return encodeURIComponent(str)
    .replace(/\+/g, "%20")
    .replace(/\*/g, "%2A")
    .replace(/%7E/g, "~");
}

function signParams(params: Record<string, string>, accessKeySecret: string): string {
  const canonical = Object.keys(params)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(params[k])}`)
    .join("&");
  const stringToSign = `GET&${percentEncode("/")}&${percentEncode(canonical)}`;
  return createHmac("sha1", `${accessKeySecret}&`).update(stringToSign, "utf8").digest("base64");
}

interface DysmsResponse {
  Code?: string;
  Message?: string;
  BizId?: string;
}

async function callDysms(action: string, bizParams: Record<string, string>): Promise<DysmsResponse> {
  const cfg = await getAlismsConfig();
  if (!cfg.accessKeyId || !cfg.accessKeySecret) {
    throw new SmsError("短信服务未配置", "SMS_NOT_CONFIGURED");
  }
  const params: Record<string, string> = {
    Format: "JSON",
    Version: API_VERSION,
    AccessKeyId: cfg.accessKeyId,
    SignatureMethod: "HMAC-SHA1",
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    SignatureVersion: "1.0",
    SignatureNonce: randomUUID(),
    RegionId: DYSMS_REGION,
    Action: action,
    ...bizParams,
  };
  params.Signature = signParams(params, cfg.accessKeySecret);
  const url = `${DYSMS_ENDPOINT}?${Object.entries(params)
    .map(([k, v]) => `${percentEncode(k)}=${percentEncode(v)}`)
    .join("&")}`;
  const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(15_000) });
  const text = await res.text();
  let json: DysmsResponse;
  try {
    json = JSON.parse(text) as DysmsResponse;
  } catch {
    throw new SmsError(`短信网关响应异常（HTTP ${res.status}）`, "SMS_GATEWAY_ERROR");
  }
  return json;
}

// ---------- 发送与校验 ----------

export interface SendSmsResult {
  sent: boolean;
  mock: boolean;
  devCode?: string;
  retryAfter: number;
}

/** 发送验证码（带频率与防刷限制）；scenario 决定使用哪个模板，默认登录 */
export async function sendSmsCode(phone: string, scenario: SmsScenario = "login"): Promise<SendSmsResult> {
  if (!isValidPhone(phone)) throw new SmsError("手机号格式不正确", "INVALID_PHONE");

  const supabase = getSupabaseClient();

  // 60s 重发间隔
  const since = new Date(Date.now() - RESEND_INTERVAL_SECONDS * 1000).toISOString();
  const { count: recent } = await supabase
    .from("sms_codes")
    .select("id", { count: "exact", head: true })
    .eq("phone", phone)
    .gte("created_at", since);
  if ((recent ?? 0) > 0) {
    throw new SmsError(`发送太频繁，请 ${RESEND_INTERVAL_SECONDS} 秒后再试`, "SMS_TOO_FREQUENT");
  }

  // 单号每日上限（按北京时间自然日计）
  const { count: today } = await supabase
    .from("sms_codes")
    .select("id", { count: "exact", head: true })
    .eq("phone", phone)
    .gte("created_at", chinaDayStartIso());
  if ((today ?? 0) >= DAILY_LIMIT) {
    throw new SmsError("该手机号今日发送次数已达上限，请明天再试", "SMS_DAILY_LIMIT");
  }

  const code = String(randomInt(0, 1_000_000)).padStart(CODE_LENGTH, "0");
  const mock = await isSmsMock();

  if (!mock) {
    const cfg = await getAlismsConfig();
    const templateCode = cfg.templates[scenario];
    if (!templateCode) {
      throw new SmsError("短信模板未配置", "SMS_NOT_CONFIGURED");
    }
    const resp = await callDysms("SendSms", {
      PhoneNumbers: phone,
      SignName: cfg.signName ?? "",
      TemplateCode: templateCode,
      TemplateParam: JSON.stringify({ code }),
    });
    if (resp.Code !== "OK") {
      console.error("[sms] SendSms 失败:", resp.Code, resp.Message);
      throw new SmsError("验证码发送失败，请稍后重试", "SMS_SEND_FAILED");
    }
  }

  const { error } = await supabase.from("sms_codes").insert({
    phone,
    code,
    mock,
    expires_at: new Date(Date.now() + CODE_TTL_SECONDS * 1000).toISOString(),
  });
  if (error) throw new Error(`写入验证码失败: ${error.message}`);

  return {
    sent: true,
    mock,
    ...(mock ? { devCode: code } : {}),
    retryAfter: RESEND_INTERVAL_SECONDS,
  };
}

/** 校验登录验证码（成功即消费，失败计次） */
export async function verifyLoginCode(phone: string, code: string): Promise<void> {
  if (!isValidPhone(phone)) throw new SmsError("手机号格式不正确", "INVALID_PHONE");
  if (!/^\d{4,8}$/.test(code)) throw new SmsError("验证码格式不正确", "INVALID_CODE");

  const supabase = getSupabaseClient();
  const { data: row, error } = await supabase
    .from("sms_codes")
    .select("id, code, mock, attempts, expires_at, consumed_at")
    .eq("phone", phone)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`查询验证码失败: ${error.message}`);

  const fail = async (message: string, codeName: string, countAttempt: boolean): Promise<never> => {
    if (row && countAttempt) {
      await supabase.from("sms_codes").update({ attempts: (row.attempts as number) + 1 }).eq("id", row.id as number);
    }
    throw new SmsError(message, codeName);
  };

  if (!row || row.consumed_at) return fail("请先获取验证码", "CODE_NOT_FOUND", false);
  if (new Date(row.expires_at as string).getTime() < Date.now()) {
    return fail("验证码已过期，请重新获取", "CODE_EXPIRED", false);
  }
  if ((row.attempts as number) >= MAX_ATTEMPTS) {
    return fail("尝试次数过多，请重新获取验证码", "CODE_TOO_MANY_ATTEMPTS", false);
  }
  if (row.code !== code) return fail("验证码不正确", "CODE_MISMATCH", true);

  // 短信服务（dysmsapi SendSms）无服务端二次确认接口，验证码已由本地比对完成
  // 加 .select + 受影响行校验，防并发下同码被复用（两请求同时通过比对后同时消费）
  const { data: consumedRows, error: consumeError } = await supabase
    .from("sms_codes")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", row.id as number)
    .is("consumed_at", null)
    .select("id");
  if (consumeError) throw new Error(`消费验证码失败: ${consumeError.message}`);
  if (!consumedRows || consumedRows.length === 0) {
    throw new SmsError("验证码已使用，请重新获取", "CODE_ALREADY_USED");
  }
}

/** 后台连通性测试：向指定手机号发送真实验证码（需已配置完整） */
export async function testSmsConnectivity(phone: string): Promise<{ ok: boolean; detail: string }> {
  if (!isValidPhone(phone)) return { ok: false, detail: "测试手机号格式不正确" };
  if (!(await isSmsConfigured())) return { ok: false, detail: "短信服务未配置完整（需 AccessKey/签名/模板）" };
  const cfg = await getAlismsConfig();
  const templateCode = cfg.templates.login;
  if (!templateCode) return { ok: false, detail: "登录模板未配置（需在后台补全短信模板）" };
  try {
    const resp = await callDysms("SendSms", {
      PhoneNumbers: phone,
      SignName: cfg.signName ?? "",
      TemplateCode: templateCode,
      TemplateParam: JSON.stringify({ code: String(randomInt(0, 1_000_000)).padStart(CODE_LENGTH, "0") }),
    });
    if (resp.Code === "OK") {
      return { ok: true, detail: `发送成功（BizId: ${resp.BizId ?? "-"}），请查收短信` };
    }
    return { ok: false, detail: `网关返回 ${resp.Code ?? "UNKNOWN"}：${resp.Message ?? "无详情"}` };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : "调用异常" };
  }
}
