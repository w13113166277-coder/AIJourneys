import { NextResponse } from 'next/server';
import { createSession, SESSION_COOKIE, sessionCookieOptions, AccountDisabledError } from '@/server/auth';
import { upsertDevUser } from '@/server/users-repo';
import { simulateLoginEnabled } from '@/server/login-mode';

export const dynamic = 'force-dynamic';

// 手机号宽松校验：11 位数字、1 开头（与报名接口保持一致的测试友好度）
const PHONE_RE = /^1\d{10}$/;
// 允许字母数字与 : _ -（冒号用于 demo:acha 这类可读分组前缀）
const DEV_KEY_RE = /^[a-zA-Z0-9:_-]{8,64}$/;

interface DevLoginBody {
  nickname?: unknown;
  phone?: unknown;
  avatar_url?: unknown;
  dev_key?: unknown;
}

/**
 * POST /api/auth/dev-login —— 模拟登录（DEV ONLY）
 * body: { dev_key, nickname, phone?, avatar_url? }
 * 沿用真实 users 表 + auth_sessions 会话机制，仅跳过微信网页授权。
 * 关闭模拟登录（SIMULATE_LOGIN=false，生产默认）时返回 404。
 */
export async function POST(request: Request): Promise<Response> {
  if (!simulateLoginEnabled()) {
    return NextResponse.json({ error: '模拟登录未开启' }, { status: 404 });
  }

  let body: DevLoginBody;
  try {
    body = (await request.json()) as DevLoginBody;
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 });
  }

  const devKey = typeof body.dev_key === 'string' ? body.dev_key.trim() : '';
  const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const avatarUrl = typeof body.avatar_url === 'string' ? body.avatar_url.trim() : '';

  if (!DEV_KEY_RE.test(devKey)) {
    return NextResponse.json({ error: '缺少有效的设备标识' }, { status: 400 });
  }
  if (!nickname || nickname.length > 24) {
    return NextResponse.json({ error: '请输入 1-24 字昵称' }, { status: 400 });
  }
  if (phone && !PHONE_RE.test(phone)) {
    return NextResponse.json({ error: '手机号格式不正确' }, { status: 400 });
  }
  // 模拟头像为前端生成的 data URI，限制长度，避免异常大文本入库
  if (avatarUrl && (!avatarUrl.startsWith('data:image/svg+xml') || avatarUrl.length > 4000)) {
    return NextResponse.json({ error: '头像数据不合法' }, { status: 400 });
  }

  try {
    const user = await upsertDevUser({
      devKey,
      nickname,
      avatarUrl: avatarUrl || null,
      phone: phone || null,
    });
    const { token, expiresAt } = await createSession(user.id, request.headers.get('user-agent'));

    const res = NextResponse.json({
      user: {
        id: user.id,
        nickname: user.nickname,
        avatar_url: user.avatar_url,
        phone: user.phone,
      },
    });
    // 与管理后台一致：仅生产 HTTPS 环境带 Secure，保证 HTTP 预览可回传
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
    return res;
  } catch (err) {
    if (err instanceof AccountDisabledError) {
      return NextResponse.json({ error: '该账号已被禁用，请联系管理员', code: 'ACCOUNT_DISABLED' }, { status: 403 });
    }
    console.error('[POST /api/auth/dev-login]', err);
    return NextResponse.json({ error: '模拟登录失败，请稍后重试' }, { status: 500 });
  }
}
