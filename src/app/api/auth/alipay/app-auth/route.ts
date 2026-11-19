import { NextResponse } from 'next/server';
import { createSession, SESSION_COOKIE, sessionCookieOptions } from '@/server/auth';
import { AlipayError, exchangeAlipayAuthCode, buildAlipayAuthInfo } from '@/server/alipay-service';
import { findOrCreateAlipayUser } from '@/server/users-repo';
import { recordAgreement } from '@/server/agreement';

export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/alipay/app-auth —— 支付宝 App 授权（原生 SDK）登录
 * body: { auth_code }（AlipaySDK.auth 回传的授权码）
 * 流程：auth_code 换用户 → 创建/关联用户 → 记录协议同意 → 写会话 → 返回 JSON + 会话 cookie
 */
export async function POST(request: Request): Promise<Response> {
  let authCode: string | undefined;
  try {
    const body = (await request.json()) as { auth_code?: string };
    authCode = body.auth_code;
  } catch {
    return NextResponse.json({ error: '请求体格式错误', code: 'BAD_REQUEST' }, { status: 400 });
  }

  if (!authCode || typeof authCode !== 'string') {
    return NextResponse.json({ error: '缺少授权码', code: 'AUTH_CODE_REQUIRED' }, { status: 400 });
  }

  try {
    const profile = await exchangeAlipayAuthCode(authCode);
    const user = await findOrCreateAlipayUser(profile);
    await recordAgreement(user.id, user.agreement_version);
    const { token, expiresAt } = await createSession(user.id, request.headers.get('user-agent'));

    const res = NextResponse.json({
      ok: true,
      need_bind_phone: !user.phone,
      user: {
        id: user.id,
        nickname: user.nickname,
        avatar_url: user.avatar_url,
        phone: user.phone,
        points: user.points,
        level: Math.max(0, Math.floor(user.points / 100)),
        create_trip_banned_until: user.create_trip_banned_until,
      },
    });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
    return res;
  } catch (err) {
    if (err instanceof AlipayError) {
      return NextResponse.json({ error: err.message, code: 'ALIPAY_FAILED' }, { status: 502 });
    }
    console.error('[POST /api/auth/alipay/app-auth]', err);
    return NextResponse.json({ error: '支付宝登录暂时不可用，请稍后重试', code: 'ALIPAY_FAILED' }, { status: 502 });
  }
}

/**
 * GET /api/auth/alipay/app-auth —— 返回 authInfo（App 端 AlipaySDK.auth 入参）
 * 登录前先取 authInfo，再在原生侧调用 AlipaySDK.auth(authInfo) 唤起支付宝授权
 */
export async function GET(): Promise<Response> {
  try {
    const { authInfo, targetId } = await buildAlipayAuthInfo();
    return NextResponse.json({ ok: true, auth_info: authInfo, target_id: targetId });
  } catch (err) {
    if (err instanceof AlipayError) {
      return NextResponse.json({ error: err.message, code: 'NOT_CONFIGURED' }, { status: 503 });
    }
    console.error('[GET /api/auth/alipay/app-auth]', err);
    return NextResponse.json({ error: '支付宝登录暂不可用', code: 'ALIPAY_FAILED' }, { status: 502 });
  }
}
