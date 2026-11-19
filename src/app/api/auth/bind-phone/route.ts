import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/server/auth';
import { verifyLoginCode, SmsError } from '@/server/sms-service';
import { bindPhone, PhoneConflictError } from '@/server/users-repo';

export const dynamic = 'force-dynamic';

interface BindBody {
  phone?: unknown;
  code?: unknown;
}

/**
 * POST /api/auth/bind-phone —— 微信/支付宝登录后绑定手机号
 * body: { phone, code }
 * 需登录；校验短信验证码后把手机号写入当前用户档案
 */
export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: '请先登录' }, { status: 401 });

  let body: BindBody;
  try {
    body = (await request.json()) as BindBody;
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 });
  }
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const code = typeof body.code === 'string' ? body.code.trim() : '';

  if (!/^1\d{10}$/.test(phone)) {
    return NextResponse.json({ error: '请输入正确的 11 位手机号' }, { status: 400 });
  }
  if (!/^\d{4,8}$/.test(code)) {
    return NextResponse.json({ error: '请输入验证码' }, { status: 400 });
  }

  try {
    await verifyLoginCode(phone, code);
  } catch (err) {
    if (err instanceof SmsError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 400 });
    }
    console.error('[POST /api/auth/bind-phone] verify', err);
    return NextResponse.json({ error: '验证失败，请稍后重试' }, { status: 500 });
  }

  try {
    await bindPhone(user.id, phone);
    return NextResponse.json({ ok: true, phone });
  } catch (err) {
    // 手机号已被其他账号占用属于业务冲突 → 400 明确提示（不要吞成 500）
    if (err instanceof PhoneConflictError) {
      return NextResponse.json({ error: err.message, code: 'PHONE_CONFLICT' }, { status: 400 });
    }
    console.error('[POST /api/auth/bind-phone] bind', err);
    return NextResponse.json({ error: '绑定失败，请稍后重试' }, { status: 500 });
  }
}
