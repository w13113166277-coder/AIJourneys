import { NextResponse } from 'next/server';
import { adminDevLoginEnabled } from '@/server/admin-auth';

export const dynamic = 'force-dynamic';

/**
 * GET /admin/api/auth/config —— 登录页公开接口（无需管理员会话）
 * 返回开发模式开关，登录页据此展示「一键免密登录（开发模式）」按钮。
 */
export async function GET(): Promise<Response> {
  return NextResponse.json({ dev_login: adminDevLoginEnabled() });
}
