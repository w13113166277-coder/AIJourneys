/**
 * DELETE /api/guides/comments/:id — 删除评论（评论作者本人或攻略作者）
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { deleteGuideComment } from "@/server/guide-social-repo";

export const runtime = "nodejs";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function DELETE(request: NextRequest, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const { id } = await ctx.params;
  const commentId = Number(id);
  if (!Number.isFinite(commentId)) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });
  try {
    const result = await deleteGuideComment(user.id, commentId);
    if (!result.deleted) return NextResponse.json({ error: "评论不存在", code: "NOT_FOUND" }, { status: 404 });
    return NextResponse.json({ deleted: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "删除失败";
    return NextResponse.json({ error: msg, code: "FORBIDDEN" }, { status: 403 });
  }
}
