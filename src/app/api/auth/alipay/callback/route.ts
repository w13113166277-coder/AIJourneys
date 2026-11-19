import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  createSession,
  OAUTH_REDIRECT_COOKIE,
  OAUTH_STATE_COOKIE,
  SESSION_COOKIE,
  sessionCookieOptions,
} from '@/server/auth';
import { AlipayError, exchangeAlipayAuthCode } from '@/server/alipay-service';
import { findOrCreateAlipayUser } from '@/server/users-repo';
import { recordAgreement } from '@/server/agreement';

export const dynamic = 'force-dynamic';

/**
 * GET /api/auth/alipay/callback —— 支付宝授权回调
 * 校验 state 防 CSRF → auth_code 换用户信息 → 创建/关联用户 → 写会话 → 重定向回首页
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const authCode = url.searchParams.get('auth_code');
  const state = url.searchParams.get('state');
  const origin = url.origin;

  const fail = (msg: string) => NextResponse.redirect(`${origin}/?auth_error=${encodeURIComponent(msg)}`);

  if (!authCode || !state) return fail('支付宝授权参数缺失');
  const store = await cookies();
  const expectState = store.get(OAUTH_STATE_COOKIE)?.value;
  if (!expectState || expectState !== state) return fail('授权状态校验失败，请重试');

  try {
    const profile = await exchangeAlipayAuthCode(authCode);
    const user = await findOrCreateAlipayUser(profile);
    // 授权跳转前已勾选协议（authorize 带 agreed=1），登录成功即记录同意
    await recordAgreement(user.id, user.agreement_version);
    const { token, expiresAt } = await createSession(user.id, request.headers.get('user-agent'));

    const back = store.get(OAUTH_REDIRECT_COOKIE)?.value || '/';
    let safeBack = back.startsWith('/') ? back : '/';
    // 支付宝用户首次登录无手机号：带上 bind_phone=1 让前端引导绑定
    if (!user.phone) {
      safeBack = `${safeBack}${safeBack.includes('?') ? '&' : '?'}bind_phone=1`;
    }
    const res = NextResponse.redirect(`${origin}${safeBack}`);
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
    res.cookies.delete(OAUTH_STATE_COOKIE);
    res.cookies.delete(OAUTH_REDIRECT_COOKIE);
    return res;
  } catch (err) {
    if (err instanceof AlipayError) return fail(err.message);
    console.error('[GET /api/auth/alipay/callback]', err);
    return fail('支付宝登录暂时不可用，请稍后重试');
  }
}
