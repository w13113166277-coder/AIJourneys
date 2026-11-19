import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSession, SESSION_COOKIE, sessionCookieOptions } from '@/server/auth';
import { createUsernameUser, isUsernameTaken, UserRepoError } from '@/server/users-repo';
import { hashUserPassword, isValidUsername, passwordStrengthError } from '@/server/password';
import { userLevel } from '@/lib/level';

export const dynamic = 'force-dynamic';

const registerSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名').max(32),
  password: z.string().min(1, '请输入密码').max(64),
  nickname: z.string().trim().min(1).max(24).optional(),
  agree_terms: z.boolean().optional(),
  agree_disclaimer: z.boolean().optional(),
});

/**
 * POST /api/auth/register —— 用户名注册
 * body: { username, password, nickname?, agree_terms, agree_disclaimer }
 * 用户名唯一（大小写不敏感）；密码强度：8-64 位且含字母+数字；
 * 须勾选同意《用户协议》与《免责声明》（agree_terms && agree_disclaimer）
 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 });
  }
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '参数不完整' }, { status: 400 });
  }
  const { username, password, nickname } = parsed.data;

  // 协议勾选校验：注册须同意《用户协议》与《免责声明》
  if (!parsed.data.agree_terms || !parsed.data.agree_disclaimer) {
    return NextResponse.json(
      { error: '请先勾选并同意《用户协议》和《免责声明》', code: 'TERMS_NOT_AGREED' },
      { status: 400 },
    );
  }

  if (!isValidUsername(username)) {
    return NextResponse.json(
      { error: '用户名需 4-20 位，字母开头，仅含字母/数字/下划线', code: 'INVALID_USERNAME' },
      { status: 400 },
    );
  }
  const strengthErr = passwordStrengthError(password);
  if (strengthErr) {
    return NextResponse.json({ error: strengthErr, code: 'WEAK_PASSWORD' }, { status: 400 });
  }

  try {
    if (await isUsernameTaken(username)) {
      return NextResponse.json({ error: '该用户名已被注册，换一个试试', code: 'USERNAME_TAKEN' }, { status: 409 });
    }
    const user = await createUsernameUser({ username, passwordHash: hashUserPassword(password), nickname });
    const { token, expiresAt } = await createSession(user.id, request.headers.get('user-agent'));

    const res = NextResponse.json({
      user: {
        id: user.id,
        nickname: user.nickname,
        avatar_url: user.avatar_url,
        username: user.username,
        real_name_verified: user.real_name_verified,
        points: user.points,
        level: userLevel(user.points),
        agreement_version: user.agreement_version,
        agreed_at: user.agreed_at,
      },
    }, { status: 201 });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
    return res;
  } catch (err) {
    if (err instanceof UserRepoError && err.code === 'USERNAME_TAKEN') {
      return NextResponse.json({ error: err.message, code: 'USERNAME_TAKEN' }, { status: 409 });
    }
    console.error('[POST /api/auth/register]', err);
    return NextResponse.json({ error: '注册失败，请稍后重试' }, { status: 500 });
  }
}
