import { NextResponse } from 'next/server';
import { AccountDisabledError, createSession, SESSION_COOKIE, sessionCookieOptions } from '@/server/auth';
import { ensureDemoUser, seedDemoData, DEMO_NICKNAME } from '@/server/demo-service';

export const dynamic = 'force-dynamic';

// 进程内种子互斥：并发点击「一键体验」时串行执行，避免重复种子/唯一索引竞争
let seeding: Promise<void> | null = null;
async function seedOnce(): Promise<void> {
  if (!seeding) {
    seeding = seedDemoData()
      .then(() => undefined)
      .finally(() => {
        seeding = null;
      });
  }
  await seeding;
}

/**
 * POST /api/auth/demo-login —— 一键体验（演示模式）
 * 无需注册：登录为固定演示账号「演示用户」，幂等补齐演示数据
 * （10 个用户 + 约 200 条攻略/旅行/群聊/收藏/点赞/评论/评价/通知），供评委/访客直接体验完整功能。
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const user = await ensureDemoUser();
    await seedOnce();
    const { token, expiresAt } = await createSession(user.id, request.headers.get('user-agent'));
    const res = NextResponse.json({
      user: {
        id: user.id,
        nickname: user.nickname || DEMO_NICKNAME,
        avatar_url: user.avatar_url,
        phone: user.phone,
        is_demo: true,
      },
    });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
    return res;
  } catch (err) {
    if (err instanceof AccountDisabledError) {
      return NextResponse.json({ error: '演示账号已被禁用，请联系管理员重置', error_code: 'ACCOUNT_DISABLED' }, { status: 403 });
    }
    console.error('[POST /api/auth/demo-login]', err);
    return NextResponse.json({ error: '演示模式启动失败，请稍后重试' }, { status: 500 });
  }
}
