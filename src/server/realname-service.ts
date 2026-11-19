import "server-only";
import { getRealnameApiConfig } from "@/server/settings-repo";

/** 身份证二要素核验结果 */
export interface RealnameVerifyResult {
  /** 是否匹配（姓名与身份证号一致） */
  matched: boolean;
  /** 原始响应（诊断用） */
  raw: string;
}

/**
 * 阿里云市场「身份证二要素」核验（cmapi00066570）：姓名 + 身份证号 → 是否一致。
 * 鉴权 Authorization: APPCODE <appCode>；GET 查询参数 name/idcard。
 * 调用地址以用户在阿里云市场控制台「开发配置」页的 host+path 为准（已存 app_settings realname_api_url）。
 */
export async function verifyIdName(name: string, idCard: string): Promise<RealnameVerifyResult> {
  const cfg = await getRealnameApiConfig();
  if (!cfg.appCode || !cfg.apiUrl) {
    throw new Error("实名核验服务未配置，请在后台填写 AppCode 与调用地址");
  }

  const url = new URL(cfg.apiUrl);
  url.searchParams.set("name", name);
  url.searchParams.set("idcard", idCard);

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      headers: { Authorization: `APPCODE ${cfg.appCode}` },
      cache: "no-store",
    });
  } catch (err) {
    console.error("[realname] 请求失败:", err);
    throw new Error("实名核验请求失败，请稍后重试");
  }

  const text = await res.text();
  if (!res.ok) {
    console.error(`[realname] HTTP ${res.status}:`, text);
    throw new Error(`实名核验请求失败（HTTP ${res.status}）`);
  }

  const matched = parseMatched(text);
  if (matched === null) {
    console.error("[realname] 无法解析响应:", text);
    throw new Error("实名核验响应解析失败，请检查调用地址与返回格式");
  }
  return { matched, raw: text };
}

/** 解析常见匹配结果：true=匹配，false=不匹配，null=无法识别 */
function parseMatched(text: string): boolean | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const root = json as Record<string, unknown>;

  // 常见返回形态 1：{ code: 0, message: "成功", result: { is_match: true } } 或 { code:0, result:"一致" }
  const result = (root.result ?? root.data) as Record<string, unknown> | string | undefined;
  if (result && typeof result === "object") {
    const m = result.is_match ?? result.isMatch ?? result.match ?? result.matched;
    if (typeof m === "boolean") return m;
    const s = result.result ?? result.status ?? result.code;
    if (typeof s === "string") return parseStatusString(s);
    if (typeof s === "number") return s === 0 || s === 1;
  }
  if (typeof result === "string") return parseStatusString(result);

  // 常见返回形态 2：{ code: 0, message: "成功" }（code 0 或 error_code 0 = 成功，1/2 = 不匹配/无此号）
  const code = root.code ?? root.error_code ?? root.status ?? root.respCode;
  if (typeof code === "number") return code === 0;
  if (typeof code === "string") return parseStatusString(code);

  // 常见返回形态 3：{ success: true }
  if (typeof root.success === "boolean") return root.success;

  return null;
}

/** 状态字符串 → 是否匹配；常见值：0/1/2、一致/不一致、01/02、T/F、true/false */
function parseStatusString(s: string): boolean | null {
  const v = s.trim().toLowerCase();
  if (v === "0" || v === "一致" || v === "匹配" || v === "01" || v === "t" || v === "true" || v === "yes") return true;
  if (v === "1" || v === "2" || v === "不一致" || v === "不匹配" || v === "无此号" || v === "02" || v === "03" || v === "f" || v === "false" || v === "no") return false;
  return null;
}
