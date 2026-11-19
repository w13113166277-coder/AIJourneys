/**
 * POST /api/notifications/read — 标记已读（body: { id } 单条 或 { all: true } 全部；需登录）
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { markNotificationsRead } from "@/server/notifications-repo";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  let body: { id?: unknown; all?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误", code: "BAD_JSON" }, { status: 400 });
  }
  if (body.all === true) {
    await markNotificationsRead(user.id);
    return NextResponse.json({ ok: true });
  }
  const id = Number(body.id);
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "缺少通知 id", code: "BAD_ID" }, { status: 400 });
  }
  await markNotificationsRead(user.id, id);
  return NextResponse.json({ ok: true });
}
