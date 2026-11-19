import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSession, AccountDisabledError, SESSION_COOKIE, sessionCookieOptions } from '@/server/auth';
import { findUserForPasswordLogin, touchLastLogin, UserRepoError } from '@/server/users-repo';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
  verifyUserPassword,
} from '@/server/password';
import { AGREEMENT_VERSION, recordAgreement } from '@/server/agreement';
import { userLevel } from '@/lib/level';

export const dynamic = 'force-dynamic';

const loginSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名').max(32),
  password: z.string().min(1, '请输入密码').max(64),
  agree_terms: z.boolean().optional(),
  agree_disclaimer: z.boolean().optional(),
});

/**
 * POST /api/auth/password-login —— 用户名 + 密码登录
 * 须勾选同意《用户协议》与《免责声明》；防暴力破解：同一 用户名+IP 10 分钟内最多失败 5 次（429）
 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 });
  }
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '参数不完整' }, { status: 400 });
  }
  const { username, password } = parsed.data;

  // 协议勾选校验：登录须同意《用户协议》与《免责声明》
  if (!parsed.data.agree_terms || !parsed.data.agree_disclaimer) {
    return NextResponse.json(
      { error: '请先勾选并同意《用户协议》和《免责声明》', code: 'TERMS_NOT_AGREED' },
      { status: 400 },
    );
  }

  // 优先信任反向代理注入的 x-real-ip；XFF 首段可被客户端伪造，仅作兜底。
  // 另加「仅用户名」维度兜底，防攻击者轮换伪造 IP 绕过限流。
  const ip = request.headers.get('x-real-ip')?.trim()
    || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || 'unknown';
  const rateKey = `${username.toLowerCase()}|${ip}`;
  const userRateKey = `user|${username.toLowerCase()}`;
  const rate = checkLoginRateLimit(rateKey);
  const userRate = checkLoginRateLimit(userRateKey);
  if (!rate.allowed || !userRate.allowed) {
    const retry = Math.max(rate.retryAfterSec, userRate.retryAfterSec);
    return NextResponse.json(
      { error: `失败次数过多，请 ${Math.ceil(retry / 60)} 分钟后再试`, code: 'RATE_LIMITED' },
      { status: 429, headers: { 'Retry-After': String(retry) } },
    );
  }

  try {
    const { user, passwordHash } = await findUserForPasswordLogin(username);
    if (!passwordHash || !verifyUserPassword(password, passwordHash)) {
      recordLoginFailure(rateKey);
      recordLoginFailure(userRateKey);
      return NextResponse.json({ error: '用户名或密码不正确', code: 'BAD_CREDENTIALS' }, { status: 401 });
    }
    clearLoginFailures(rateKey);
    clearLoginFailures(userRateKey);
    await touchLastLogin(user.id);
    const agreementRecorded = await recordAgreement(user.id, user.agreement_version);
    const { token, expiresAt } = await createSession(user.id, request.headers.get('user-agent'));

    const res = NextResponse.json({
      user: {
        id: user.id,
        nickname: user.nickname,
        avatar_url: user.avatar_url,
        username: user.username,
        real_name_verified: user.real_name_verified,
        real_name_masked: user.real_name_masked,
        points: user.points,
        level: userLevel(user.points),
        create_trip_banned_until: user.create_trip_banned_until,
        agreement_version: agreementRecorded ? AGREEMENT_VERSION : user.agreement_version,
        agreed_at: agreementRecorded ? new Date().toISOString() : user.agreed_at,
      },
    });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
    return res;
  } catch (err) {
    if (err instanceof AccountDisabledError) {
      return NextResponse.json({ error: '账号已被禁用，请联系客服', code: 'ACCOUNT_DISABLED' }, { status: 403 });
    }
    if (err instanceof UserRepoError) {
      recordLoginFailure(rateKey);
      recordLoginFailure(userRateKey);
      return NextResponse.json({ error: '用户名或密码不正确', code: 'BAD_CREDENTIALS' }, { status: 401 });
    }
    console.error('[POST /api/auth/password-login]', err);
    return NextResponse.json({ error: '登录失败，请稍后重试' }, { status: 500 });
  }
}
