import { NextResponse } from 'next/server';
import { verifyLoginCode, SmsError } from '@/server/sms-service';
import { findOrCreatePhoneUser } from '@/server/users-repo';
import { createSession, SESSION_COOKIE, sessionCookieOptions, AccountDisabledError } from '@/server/auth';
import { recordAgreement } from '@/server/agreement';

export const dynamic = 'force-dynamic';

interface VerifyBody {
  phone?: unknown;
  code?: unknown;
}

/**
 * POST /api/auth/sms/verify —— 校验验证码并完成登录
 * body: { phone, code }
 * 首次登录自动注册（默认昵称 + 随机头像）；沿用 auth_sessions 30 天会话
 */
export async function POST(request: Request): Promise<Response> {
  let body: VerifyBody;
  try {
    body = (await request.json()) as VerifyBody;
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 });
  }
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const code = typeof body.code === 'string' ? body.code.trim() : '';

  try {
    await verifyLoginCode(phone, code);
  } catch (err) {
    if (err instanceof SmsError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 400 });
    }
    console.error('[POST /api/auth/sms/verify] verify', err);
    return NextResponse.json({ error: '登录失败，请稍后重试' }, { status: 500 });
  }

  try {
    const user = await findOrCreatePhoneUser(phone);
    await recordAgreement(user.id, user.agreement_version);
    const { token, expiresAt } = await createSession(user.id, request.headers.get('user-agent'));
    const res = NextResponse.json({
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
    if (err instanceof AccountDisabledError) {
      return NextResponse.json({ error: '该账号已被禁用，请联系管理员', code: 'ACCOUNT_DISABLED' }, { status: 403 });
    }
    console.error('[POST /api/auth/sms/verify] session', err);
    return NextResponse.json({ error: '登录失败，请稍后重试' }, { status: 500 });
  }
}
