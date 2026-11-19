import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin, badRequest, serverError } from "@/server/admin-api-utils";
import { batchDeleteGuidesAdmin, batchSetGuideStatusAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

const batchSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(200),
  action: z.enum(["delete", "remove", "restore"]),
});

/** POST /admin/api/guides/batch 批量删除/下架/恢复攻略（管理后台多选） */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    const body = (await request.json().catch(() => ({}))) as unknown;
    const parsed = batchSchema.safeParse(body);
    if (!parsed.success) return badRequest("参数错误");
    const { ids, action } = parsed.data;
    if (action === "delete") await batchDeleteGuidesAdmin(ids);
    else await batchSetGuideStatusAdmin(ids, action === "remove" ? "removed" : "active");
    return NextResponse.json({ ok: true, count: ids.length });
  } catch (e) {
    return serverError(e, "批量操作攻略");
  }
}
