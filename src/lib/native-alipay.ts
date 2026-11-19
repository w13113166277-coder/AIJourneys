import { registerPlugin } from '@capacitor/core';

/** 支付宝 App 授权原生插件（AlipaySDK.auth）桥接接口 */
export interface AlipayAuthPlugin {
  auth(options: { authInfo: string }): Promise<{ authCode: string }>;
}

const AlipayAuth = registerPlugin<AlipayAuthPlugin>('AlipayAuth');

/**
 * 唤起支付宝 App 授权（原生 SDK），成功返回 auth_code。
 * 仅原生环境可用；web 环境调用会抛错，调用方应先判 Capacitor.isNativePlatform() 并降级 H5 网页登录。
 */
export async function alipayAuth(authInfo: string): Promise<string> {
  const { authCode } = await AlipayAuth.auth({ authInfo });
  return authCode;
}
