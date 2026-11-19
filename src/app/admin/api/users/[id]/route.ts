import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin, serverError } from "@/server/admin-api-utils";
import { setUserStatusAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

const schema = z.object({
  status: z.enum(["active", "disabled"]),
});

/** PATCH /admin/api/users/[id] 禁用/启用用户 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as unknown;
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "参数错误" }, { status: 400 });
    }
    await setUserStatusAdmin(Number(id), parsed.data.status);
    return NextResponse.json({ ok: true, status: parsed.data.status });
  } catch (e) {
    return serverError(e, "更新用户状态");
  }
}
