import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/server/auth';
import { getUserPasswordHash, updateUserPassword } from '@/server/users-repo';
import { hashUserPassword, passwordStrengthError, verifyUserPassword } from '@/server/password';

export const dynamic = 'force-dynamic';

const changeSchema = z.object({
  old_password: z.string().min(1, '请输入原密码').max(64),
  new_password: z.string().min(1, '请输入新密码').max(64),
});

/**
 * POST /api/auth/password/change —— 登录后修改密码（基础版找回/重置流程）
 * body: { old_password, new_password }；需登录且账号已设置过密码
 */
export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: '请先登录', code: 'AUTH_REQUIRED' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 });
  }
  const parsed = changeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '参数不完整' }, { status: 400 });
  }

  try {
    const currentHash = await getUserPasswordHash(user.id);
    if (!currentHash) {
      return NextResponse.json(
        { error: '当前账号未设置过密码，无法修改', code: 'NO_PASSWORD' },
        { status: 400 },
      );
    }
    if (!verifyUserPassword(parsed.data.old_password, currentHash)) {
      return NextResponse.json({ error: '原密码不正确', code: 'BAD_OLD_PASSWORD' }, { status: 400 });
    }
    const strengthErr = passwordStrengthError(parsed.data.new_password);
    if (strengthErr) {
      return NextResponse.json({ error: strengthErr, code: 'WEAK_PASSWORD' }, { status: 400 });
    }
    await updateUserPassword(user.id, hashUserPassword(parsed.data.new_password));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/auth/password/change]', err);
    return NextResponse.json({ error: '修改密码失败' }, { status: 500 });
  }
}
