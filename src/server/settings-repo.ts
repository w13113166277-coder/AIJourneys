import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";

/**
 * 系统配置仓储：app_settings 表读写 + 进程内短缓存。
 * 敏感值（密码哈希、Key）可写；读取方按需脱敏。
 */

const cache = new Map<string, { value: string | null; expireAt: number }>();
const TTL_MS = 30_000;

export type SettingKey =
  | "admin_username"
  | "admin_password_hash"
  | "amap_js_key"
  | "amap_security_code"
  | "amap_service_key"
  | "flyai_api_key"
  | "bailian_api_key"
  | "bailian_model"
  | "alisms_access_key_id"
  | "alisms_access_key_secret"
  | "alisms_sign_name"
  | "alisms_template_login"
  | "alisms_template_register"
  | "alisms_template_forgot"
  | "alisms_template_change"
  | "alipay_app_id"
  | "alipay_private_key"
  | "alipay_public_key"
  | "alipay_oauth_redirect"
  | "alipay_pid"
  | "alipay_aes_key"
  | "realname_appcode"
  | "realname_api_url";

export async function getSetting(key: string): Promise<string | null> {
  const hit = cache.get(key);
  if (hit && hit.expireAt > Date.now()) return hit.value;

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  if (error) throw new Error(`读取配置失败: ${error.message}`);

  const value = data?.value ?? null;
  cache.set(key, { value, expireAt: Date.now() + TTL_MS });
  return value;
}

export async function setSetting(key: string, value: string | null, description?: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("app_settings")
    .upsert(
      { key, value, ...(description ? { description } : {}) },
      { onConflict: "key" },
    );
  if (error) throw new Error(`保存配置失败: ${error.message}`);
  cache.set(key, { value, expireAt: Date.now() + TTL_MS });
}

export function clearSettingsCache(key?: string): void {
  if (key) cache.delete(key);
  else cache.clear();
}

/** 高德相关配置（未配置项为 null） */
export interface AmapConfig {
  jsKey: string | null;
  securityCode: string | null;
  serviceKey: string | null;
}

export async function getAmapConfig(): Promise<AmapConfig> {
  const [jsKey, securityCode, serviceKey] = await Promise.all([
    getSetting("amap_js_key"),
    getSetting("amap_security_code"),
    getSetting("amap_service_key"),
  ]);
  return { jsKey, securityCode, serviceKey };
}

/** 短信模板场景（对应阿里云短信服务的 4 个模板） */
export type SmsTemplateKey = "login" | "register" | "forgot" | "change";

/** 阿里云短信验证码服务配置（未配置项为 null） */
export interface AlismsConfig {
  accessKeyId: string | null;
  accessKeySecret: string | null;
  signName: string | null;
  templates: Record<SmsTemplateKey, string | null>;
}

export async function getAlismsConfig(): Promise<AlismsConfig> {
  const [accessKeyId, accessKeySecret, signName, login, register, forgot, change] = await Promise.all([
    getSetting("alisms_access_key_id"),
    getSetting("alisms_access_key_secret"),
    getSetting("alisms_sign_name"),
    getSetting("alisms_template_login"),
    getSetting("alisms_template_register"),
    getSetting("alisms_template_forgot"),
    getSetting("alisms_template_change"),
  ]);
  return { accessKeyId, accessKeySecret, signName, templates: { login, register, forgot, change } };
}

/** 支付宝开放平台配置（未配置项为 null；密钥只存服务端，严禁下发浏览器） */
export interface AlipayConfig {
  appId: string | null;
  privateKey: string | null;
  publicKey: string | null;
  oauthRedirect: string | null;
  /** 合作伙伴身份 PID（App 授权 authInfo 用；未填时回退 appId） */
  pid: string | null;
  /** AES 密钥（base64，解密 alipay.user.phone.share 返回的加密手机号） */
  aesKey: string | null;
}

export async function getAlipayConfig(): Promise<AlipayConfig> {
  const [appId, privateKey, publicKey, oauthRedirect, pid, aesKey] = await Promise.all([
    getSetting("alipay_app_id"),
    getSetting("alipay_private_key"),
    getSetting("alipay_public_key"),
    getSetting("alipay_oauth_redirect"),
    getSetting("alipay_pid"),
    getSetting("alipay_aes_key"),
  ]);
  return { appId, privateKey, publicKey, oauthRedirect, pid, aesKey };
}

/** 阿里云市场「身份证二要素」实名核验配置（未配置项为 null；AppCode 只存服务端） */
export interface RealnameApiConfig {
  appCode: string | null;
  apiUrl: string | null;
}

export async function getRealnameApiConfig(): Promise<RealnameApiConfig> {
  const [appCode, apiUrl] = await Promise.all([
    getSetting("realname_appcode"),
    getSetting("realname_api_url"),
  ]);
  return { appCode, apiUrl };
}
