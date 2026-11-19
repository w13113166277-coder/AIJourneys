/**
 * GET /api/notifications?page&page_size — 我的站内通知列表（需登录，倒序分页）
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { listNotifications } from "@/server/notifications-repo";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const params = request.nextUrl.searchParams;
  const page = Number(params.get("page") ?? "1");
  const pageSize = Number(params.get("page_size") ?? "20");
  const result = await listNotifications(user.id, { page, pageSize });
  return NextResponse.json(result);
}
