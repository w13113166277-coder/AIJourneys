import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin, badRequest, serverError } from "@/server/admin-api-utils";
import { deleteGuideAdmin, setGuideStatusAdmin, setGuidePublicAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

const patchSchema = z.object({
  status: z.enum(["active", "removed"]).optional(),
  is_public: z.boolean().optional(),
});

/** PATCH /admin/api/guides/[id] 下架/恢复攻略（可选公开/私密） */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return badRequest("id 不合法");
  try {
    const body = (await req.json().catch(() => ({}))) as unknown;
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) return badRequest("参数错误");
    if (parsed.data.status) await setGuideStatusAdmin(id, parsed.data.status);
    if (parsed.data.is_public != null) {
      await setGuidePublicAdmin(id, parsed.data.is_public);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return serverError(e, "更新攻略");
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return badRequest("id 不合法");
  try {
    await deleteGuideAdmin(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return serverError(e, "删除攻略");
  }
}
