import { NextResponse } from 'next/server';
import { requireAdmin } from '@/server/admin-api-utils';
import { resetDemoData } from '@/server/demo-service';

export const dynamic = 'force-dynamic';

/**
 * POST /admin/api/demo/reset —— 一键重置演示账号数据
 * 清空「演示用户」的旅行/攻略/通知/收藏（级联清理子表）并重新种子，
 * 用于演示前恢复干净的演示环境。
 */
export async function POST(): Promise<Response> {
  const { error: authError } = await requireAdmin();
  if (authError) return authError;
  try {
    const seeded = await resetDemoData();
    return NextResponse.json({ ok: true, ...seeded });
  } catch (err) {
    console.error('[POST /admin/api/demo/reset]', err);
    return NextResponse.json({ error: '重置失败，请稍后重试' }, { status: 500 });
  }
}
