import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, serverError } from "@/server/admin-api-utils";
import { listCommentsAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

/** GET /admin/api/comments 评论列表（分页/搜索） */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    const sp = request.nextUrl.searchParams;
    const result = await listCommentsAdmin({
      page: Number(sp.get("page") ?? 1),
      pageSize: Number(sp.get("pageSize") ?? 20),
      q: sp.get("q")?.trim() || undefined,
    });
    return NextResponse.json(result);
  } catch (e) {
    return serverError(e, "查询评论");
  }
}
