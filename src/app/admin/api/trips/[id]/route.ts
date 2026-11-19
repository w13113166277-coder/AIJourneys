import { NextResponse } from "next/server";
import { requireAdmin, badRequest, serverError } from "@/server/admin-api-utils";
import { deleteTripAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return badRequest("id 不合法");
  try {
    await deleteTripAdmin(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return serverError(e, "删除旅行");
  }
}
