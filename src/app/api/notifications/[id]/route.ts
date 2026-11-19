/**
 * DELETE /api/notifications/:id — 删除单条通知（仅本人；需登录）
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { deleteNotification } from "@/server/notifications-repo";

export const runtime = "nodejs";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function DELETE(request: NextRequest, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const { id } = await ctx.params;
  const nid = Number(id);
  if (!Number.isInteger(nid) || nid <= 0) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });
  const deleted = await deleteNotification(user.id, nid);
  return NextResponse.json({ deleted });
}
