import { NextResponse } from "next/server";
import { requireAdmin, badRequest, serverError } from "@/server/admin-api-utils";
import { deleteCommentAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

/** DELETE /admin/api/comments/[id] 管理员删除违规评论（顶层级联回复） */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return badRequest("id 不合法");
  try {
    await deleteCommentAdmin(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return serverError(e, "删除评论");
  }
}
