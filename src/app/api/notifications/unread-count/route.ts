/**
 * GET /api/notifications/unread-count — 我的未读通知数（需登录）
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getUnreadNotificationCount } from "@/server/notifications-repo";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const count = await getUnreadNotificationCount(user.id);
  return NextResponse.json({ count });
}
