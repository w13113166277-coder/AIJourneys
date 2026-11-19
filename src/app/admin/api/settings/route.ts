import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, badRequest, serverError } from "@/server/admin-api-utils";
import { getAmapConfig, getAlismsConfig, getAlipayConfig, getSetting, setSetting, getRealnameApiConfig } from "@/server/settings-repo";
import { getBailianApiKey, getBailianModel } from "@/server/bailian-service";
import { isSmsConfigured, isSmsMock } from "@/server/sms-service";
import { isAlipayConfigured, isAlipayMock } from "@/server/alipay-service";

export const runtime = "nodejs";

/** 读取地图配置（Key 脱敏：只回是否已配置与末 4 位） */
function maskKey(v: string | null): string | null {
  if (!v) return null;
  if (v.length <= 8) return "****";
  return `${v.slice(0, 3)}…${v.slice(-4)}`;
}

export async function GET(): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    const amap = await getAmapConfig();
    const flyaiKey = await getSetting("flyai_api_key");
    const bailianKey = await getBailianApiKey();
    const bailianModel = await getBailianModel();
    const alisms = await getAlismsConfig();
    const alipay = await getAlipayConfig();
    const realname = await getRealnameApiConfig();
    return NextResponse.json({
      amap: {
        js_key_configured: Boolean(amap.jsKey),
        js_key_preview: maskKey(amap.jsKey),
        security_code_configured: Boolean(amap.securityCode),
        service_key_configured: Boolean(amap.serviceKey),
        service_key_preview: maskKey(amap.serviceKey),
      },
      flyai: {
        api_key_configured: Boolean(flyaiKey?.trim()),
        api_key_preview: maskKey(flyaiKey),
      },
      bailian: {
        api_key_configured: Boolean(bailianKey),
        api_key_preview: maskKey(bailianKey),
        model: bailianModel,
      },
      alisms: {
        access_key_id_configured: Boolean(alisms.accessKeyId),
        access_key_id_preview: maskKey(alisms.accessKeyId),
        access_key_secret_configured: Boolean(alisms.accessKeySecret),
        sign_name_configured: Boolean(alisms.signName),
        sign_name: alisms.signName,
        template_login_configured: Boolean(alisms.templates.login),
        template_login_preview: maskKey(alisms.templates.login),
        template_register_configured: Boolean(alisms.templates.register),
        template_register_preview: maskKey(alisms.templates.register),
        template_forgot_configured: Boolean(alisms.templates.forgot),
        template_forgot_preview: maskKey(alisms.templates.forgot),
        template_change_configured: Boolean(alisms.templates.change),
        template_change_preview: maskKey(alisms.templates.change),
        ready: await isSmsConfigured(),
        mock: await isSmsMock(),
      },
      alipay: {
        app_id_configured: Boolean(alipay.appId),
        app_id: alipay.appId,
        pid_configured: Boolean(alipay.pid),
        pid: alipay.pid,
        aes_key_configured: Boolean(alipay.aesKey),
        private_key_configured: Boolean(alipay.privateKey),
        public_key_configured: Boolean(alipay.publicKey),
        oauth_redirect_configured: Boolean(alipay.oauthRedirect),
        oauth_redirect: alipay.oauthRedirect,
        /** 登录可用（AppID+私钥+公钥齐备） */
        login_ready: isAlipayConfigured(alipay),
        /** 真实通道（配置齐备且非 mock 降级） */
        real_ready: isAlipayConfigured(alipay) && !isAlipayMock(alipay),
      },
      realname: {
        appcode_configured: Boolean(realname.appCode),
        api_url_configured: Boolean(realname.apiUrl),
        api_url: realname.apiUrl,
        ready: Boolean(realname.appCode && realname.apiUrl),
      },
    });
  } catch (e) {
    return serverError(e, "获取配置");
  }
}

/** 更新高德 Key；字段为空字符串或 undefined 时不动（避免脱敏值覆盖） */
export async function PUT(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return badRequest("请求格式不正确");
  }

  const updates: Array<{ key: string; value: string; desc: string }> = [];
  const addIfProvided = (field: string, key: string, desc: string): void => {
    const v = body[field];
    if (typeof v === "string" && v.trim() !== "") {
      updates.push({ key, value: v.trim(), desc });
    }
  };
  addIfProvided("js_key", "amap_js_key", "高德 Web 端(JS API) Key");
  addIfProvided("security_code", "amap_security_code", "高德 JS API 安全密钥 securityJsCode");
  addIfProvided("service_key", "amap_service_key", "高德 Web 服务 Key（POI 搜索/地理编码，服务端使用）");
  addIfProvided("flyai_api_key", "flyai_api_key", "飞猪 AI 开放平台 API Key（服务端调用 MCP 使用）");
  addIfProvided("bailian_api_key", "bailian_api_key", "阿里云百炼 API Key（服务端调用通义千问生成攻略）");
  addIfProvided("bailian_model", "bailian_model", "百炼攻略生成模型（默认 qwen-plus）");
  addIfProvided("alisms_access_key_id", "alisms_access_key_id", "阿里云短信 AccessKey ID");
  addIfProvided("alisms_access_key_secret", "alisms_access_key_secret", "阿里云短信 AccessKey Secret");
  addIfProvided("alisms_sign_name", "alisms_sign_name", "阿里云短信签名 SignName");
  addIfProvided("alisms_template_login", "alisms_template_login", "阿里云短信模板 Code（登录）");
  addIfProvided("alisms_template_register", "alisms_template_register", "阿里云短信模板 Code（注册）");
  addIfProvided("alisms_template_forgot", "alisms_template_forgot", "阿里云短信模板 Code（找回密码）");
  addIfProvided("alisms_template_change", "alisms_template_change", "阿里云短信模板 Code（修改密码）");
  addIfProvided("alipay_app_id", "alipay_app_id", "支付宝开放平台 AppID");
  addIfProvided("alipay_pid", "alipay_pid", "支付宝合作伙伴身份 PID（App 授权登录用，2088 开头）");
  addIfProvided("alipay_aes_key", "alipay_aes_key", "支付宝 AES 密钥（base64，解密 alipay.user.phone.share 返回的加密手机号）");
  addIfProvided("alipay_private_key", "alipay_private_key", "支付宝应用私钥（RSA2）");
  addIfProvided("alipay_public_key", "alipay_public_key", "支付宝公钥");
  addIfProvided("alipay_oauth_redirect", "alipay_oauth_redirect", "支付宝授权回调地址（OAuth）");
  addIfProvided("realname_appcode", "realname_appcode", "阿里云市场「身份证二要素」实名核验 AppCode");
  addIfProvided("realname_api_url", "realname_api_url", "阿里云市场实名核验调用地址（host+path，控制台「开发配置」页复制）");

  try {
    for (const u of updates) await setSetting(u.key, u.value, u.desc);
    return NextResponse.json({ ok: true, updated: updates.map((u) => u.key) });
  } catch (e) {
    return serverError(e, "保存配置");
  }
}
