import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyLoginCode, SmsError } from '@/server/sms-service';
import { findUserByBoundPhone, updateUserPassword } from '@/server/users-repo';
import { hashUserPassword, passwordStrengthError } from '@/server/password';

export const dynamic = 'force-dynamic';

const resetSchema = z.object({
  phone: z.string().regex(/^1\d{10}$/, '请输入正确的 11 位手机号'),
  code: z.string().regex(/^\d{4,8}$/, '请输入收到的短信验证码'),
  new_password: z.string().min(1, '请输入新密码').max(64),
});

/**
 * POST /api/auth/password/reset —— 短信找回/重置密码
 * body: { phone, code, new_password }
 * 校验并消费验证码后设置新密码（适用于「找回密码」与「短信改密」）
 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 });
  }
  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '参数不完整' }, { status: 400 });
  }
  const { phone, code, new_password: newPassword } = parsed.data;

  try {
    await verifyLoginCode(phone, code);
  } catch (err) {
    if (err instanceof SmsError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 400 });
    }
    console.error('[POST /api/auth/password/reset] verify', err);
    return NextResponse.json({ error: '验证失败，请稍后重试' }, { status: 500 });
  }

  try {
    const user = await findUserByBoundPhone(phone);
    if (!user) {
      return NextResponse.json(
        { error: '该手机号尚未注册，请先注册', code: 'PHONE_NOT_REGISTERED' },
        { status: 404 },
      );
    }
    const strengthErr = passwordStrengthError(newPassword);
    if (strengthErr) {
      return NextResponse.json({ error: strengthErr, code: 'WEAK_PASSWORD' }, { status: 400 });
    }
    await updateUserPassword(user.id, hashUserPassword(newPassword));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/auth/password/reset]', err);
    return NextResponse.json({ error: '重置密码失败，请稍后重试' }, { status: 500 });
  }
}
