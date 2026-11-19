import "server-only";
import { createSign, createDecipheriv, randomBytes } from "node:crypto";
import { getAlipayConfig, type AlipayConfig } from "./settings-repo";
import { isValidIdCard } from "../lib/validation";

/**
 * 支付宝开放平台服务：OAuth 授权登录。
 * - 网关 alipay 标准 API（RSA2 签名，biz_content JSON）
 * - 配置持久化 app_settings（后台系统配置页），密钥只存服务端
 * - 未配置完整时：登录/实名入口友好降级；非生产环境实名认证走模拟路径（便于联调）
 */

const GATEWAY = "https://openapi.alipay.com/gateway.do";
const AUTH_PAGE = "https://openauth.alipay.com/oauth2/publicAppAuthorize.htm";

export function isAlipayConfigured(cfg: AlipayConfig): boolean {
  return Boolean(cfg.appId && cfg.privateKey && cfg.publicKey);
}

/** 模拟模式：显式 ALIPAY_MOCK=true，或非生产且未配置完整（实名认证联调用） */
export function isAlipayMock(cfg: AlipayConfig): boolean {
  const flag = process.env.ALIPAY_MOCK;
  if (flag === "true" || flag === "1") return true;
  if (flag === "false" || flag === "0") return false;
  return process.env.COZE_PROJECT_ENV !== "PROD" && !isAlipayConfigured(cfg);
}

export class AlipayError extends Error {
  constructor(
    message: string,
    public code: "NOT_CONFIGURED" | "GATEWAY_ERROR" | "AUTH_FAILED" | "CERT_FAILED",
  ) {
    super(message);
    this.name = "AlipayError";
  }
}

/** 归一化私钥为 PKCS8 PEM（兼容单行粘贴/带换行/带 PEM 头） */
function normalizePrivateKey(raw: string): string {
  const body = raw
    .replace(/-----BEGIN (?:RSA )?PRIVATE KEY-----/g, "")
    .replace(/-----END (?:RSA )?PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN PRIVATE KEY-----\n${lines.join("\n")}\n-----END PRIVATE KEY-----`;
}

/** 按支付宝规范生成签名串（key 字典序拼接 k=v&k=v，跳过空值与 sign） */
function buildSignContent(params: Record<string, string>): string {
  return Object.keys(params)
    .filter((k) => k !== "sign" && params[k] !== undefined && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
}

function rsa2Sign(content: string, privateKeyRaw: string): string {
  const key = normalizePrivateKey(privateKeyRaw);
  const sign = createSign("RSA-SHA256");
  sign.update(content, "utf8");
  return sign.sign(key, "base64");
}

/** 调支付宝开放平台 API */
async function callAlipay(
  cfg: AlipayConfig,
  method: string,
  bizContent: Record<string, unknown>,
  extra: { authToken?: string; topLevel?: Record<string, string> } = {},
): Promise<Record<string, unknown>> {
  if (!isAlipayConfigured(cfg)) {
    throw new AlipayError("支付宝开放平台未配置完整", "NOT_CONFIGURED");
  }
  const params: Record<string, string> = {
    app_id: cfg.appId!,
    method,
    format: "JSON",
    charset: "utf-8",
    sign_type: "RSA2",
    timestamp: new Date().toISOString().replace("T", " ").slice(0, 19),
    version: "1.0",
  };
  if (Object.keys(bizContent).length > 0) {
    params.biz_content = JSON.stringify(bizContent);
  }
  if (extra.authToken) params.auth_token = extra.authToken;
  if (extra.topLevel) {
    for (const [k, v] of Object.entries(extra.topLevel)) params[k] = v;
  }

  params.sign = rsa2Sign(buildSignContent(params), cfg.privateKey!);

  const body = new URLSearchParams(params).toString();
  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new AlipayError(`支付宝网关 HTTP ${res.status}`, "GATEWAY_ERROR");

  const text = await res.text();
  if (method === "alipay.system.oauth.token") {
    console.error("[alipay] oauth.token 原始响应:", text);
  }
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new AlipayError("支付宝网关返回非 JSON", "GATEWAY_ERROR");
  }
  // 响应键形如 alipay_system_oauth_token_response / error_response
  const responseKey = `${method.replace(/\./g, "_")}_response`;
  const payload = (data[responseKey] ?? data["error_response"]) as Record<string, unknown> | undefined;
  if (!payload) throw new AlipayError("支付宝网关返回格式异常", "GATEWAY_ERROR");
  if (payload.code !== undefined && payload.code !== "10000") {
    const msg = (payload.sub_msg as string) || (payload.msg as string) || "支付宝接口调用失败";
    throw new AlipayError(msg, "AUTH_FAILED");
  }
  return payload;
}

/** 站点对外域名（回调地址缺省用） */
function siteOrigin(): string {
  const domain = process.env.COZE_PROJECT_DOMAIN_DEFAULT || "localhost:5000";
  return `https://${domain}`;
}

/** 生成支付宝 OAuth 授权页 URL（state 防 CSRF） */
export async function buildAlipayAuthUrl(): Promise<{ url: string; state: string }> {
  const cfg = await getAlipayConfig();
  if (!isAlipayConfigured(cfg)) throw new AlipayError("支付宝登录暂未开放，请使用用户名密码登录", "NOT_CONFIGURED");
  const state = randomBytes(12).toString("hex");
  const redirect = cfg.oauthRedirect || `${siteOrigin()}/api/auth/alipay/callback`;
  const url = `${AUTH_PAGE}?app_id=${encodeURIComponent(cfg.appId!)}&scope=auth_user&state=${state}&redirect_uri=${encodeURIComponent(redirect)}`;
  return { url, state };
}

export interface AlipayUserInfo {
  alipayUserId: string;
  nickname: string | null;
  avatar: string | null;
  /** 手机号（已解密明文）；未签约/解密失败为 null */
  mobile: string | null;
}

/** 解密 alipay.user.phone.share 返回的加密手机号（AES-128-CBC，IV 取密文前 16 字节，PKCS7） */
function decryptAlipayPhone(response: string, aesKeyBase64: string): string | null {
  try {
    const key = Buffer.from(aesKeyBase64, "base64");
    const cipher = Buffer.from(response, "base64");
    if (key.length !== 16 || cipher.length <= 16) return null;
    const iv = cipher.subarray(0, 16);
    const data = cipher.subarray(16);
    const decipher = createDecipheriv("aes-128-cbc", key, iv);
    const plain = Buffer.concat([decipher.update(data), decipher.final()]);
    const json = JSON.parse(plain.toString("utf8")) as { mobile?: string };
    return json.mobile || null;
  } catch {
    return null;
  }
}

/** auth_code → access_token → 用户信息 */
export async function exchangeAlipayAuthCode(authCode: string): Promise<AlipayUserInfo> {
  const cfg = await getAlipayConfig();
  console.error("[alipay] auth_code 前缀:", authCode ? authCode.slice(0, 12) : "(空)", "长度:", authCode?.length ?? 0);
  // alipay.system.oauth.token 的 grant_type/code 必须是顶层参数（非 biz_content）
  const tokenResp = await callAlipay(cfg, "alipay.system.oauth.token", {}, {
    topLevel: { grant_type: "authorization_code", code: authCode },
  });
  const accessToken = tokenResp.access_token as string | undefined;
  // 支付宝开放平台 2.0 应用 oauth.token 返回 open_id 而非 user_id（经典 1.0 返回 user_id）
  const alipayUserId = ((tokenResp.user_id ?? tokenResp.open_id) as string | undefined) || "";
  if (!accessToken || !alipayUserId) throw new AlipayError("支付宝授权换取令牌失败", "AUTH_FAILED");

  let nickname: string | null = null;
  let avatar: string | null = null;
  try {
    const info = await callAlipay(cfg, "alipay.user.info.share", {}, { authToken: accessToken });
    nickname = (info.nick_name as string) || null;
    avatar = (info.avatar as string) || null;
  } catch {
    // user.info.share 需要额外权限包，拿不到时退化为仅 user_id 登录
  }

  // 手机号：需「获取会员手机号」权限，返回加密 response，用 AES 密钥解密
  let mobile: string | null = null;
  if (cfg.aesKey) {
    try {
      const phoneResp = await callAlipay(cfg, "alipay.user.phone.share", {}, { authToken: accessToken });
      const encrypted = (phoneResp.response as string) || null;
      if (encrypted) mobile = decryptAlipayPhone(encrypted, cfg.aesKey);
    } catch {
      // 未签约「获取会员手机号」或解密失败：退化为绑定手机号流程
    }
  }

  return { alipayUserId, nickname, avatar, mobile };
}

/** 生成支付宝 App 授权 authInfo（OpenAuthSDK 入参，App 端唤起支付宝授权并回传 auth_code） */
export async function buildAlipayAuthInfo(): Promise<{ authInfo: string; targetId: string }> {
  const cfg = await getAlipayConfig();
  if (!isAlipayConfigured(cfg)) throw new AlipayError("支付宝登录暂未开放，请使用手机号验证码登录", "NOT_CONFIGURED");
  if (!cfg.pid) throw new AlipayError("请先在后台「系统配置 → 支付宝」填写合作伙伴身份 PID（2088 开头）", "NOT_CONFIGURED");
  const targetId = `AUTH${Date.now()}${randomBytes(6).toString("hex").toUpperCase()}`;
  const params: Record<string, string> = {
    apiname: "com.alipay.account.auth",
    app_id: cfg.appId!,
    app_name: "mc",
    auth_type: "AUTHACCOUNT",
    biz_type: "openservice",
    method: "alipay.open.auth.sdk.code.get",
    pid: cfg.pid!,
    product_id: "APP_FAST_LOGIN",
    scope: "auth_user",
    sign_type: "RSA2",
    target_id: targetId,
  };
  const sign = rsa2Sign(buildSignContent(params), cfg.privateKey!);
  const ordered = Object.keys(params).sort();
  const authInfo = [...ordered.map((k) => `${k}=${params[k]}`), `sign=${sign}`].join("&");
  return { authInfo, targetId };
}

/** 身份证号完整校验（18 位：格式 + 出生日期 + 校验码，末位可 X） */
export function isValidCertNo(certNo: string): boolean {
  return isValidIdCard(certNo);
}

/** 实名姓名/证件号脱敏 */
export function maskRealName(name: string): string {
  if (name.length <= 1) return "*";
  return name[0] + "*".repeat(name.length - 1);
}

export function maskCertNo(certNo: string): string {
  if (certNo.length < 8) return "****";
  return certNo.slice(0, 4) + "*".repeat(certNo.length - 8) + certNo.slice(-4);
}
