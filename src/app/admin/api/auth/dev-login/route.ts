import { NextResponse } from 'next/server';
import { devLoginAdmin } from '@/server/admin-auth';

export const dynamic = 'force-dynamic';

/**
 * POST /admin/api/auth/dev-login —— 管理后台开发模式一键登录（DEV ONLY）
 * 跳过账号密码，直接以默认管理员身份签发 qw_admin_session。
 * 由 SIMULATE_LOGIN 控制：非生产默认开启，生产默认关闭（关闭时返回 404）。
 */
export async function POST(request: Request): Promise<Response> {
  const ok = await devLoginAdmin(request.headers.get('user-agent'));
  if (!ok) {
    return NextResponse.json({ error: '开发模式登录未开启' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
