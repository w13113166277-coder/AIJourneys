import { NextResponse } from "next/server";
import { requireAdmin, badRequest, serverError } from "@/server/admin-api-utils";
import { listTripParticipantsAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return badRequest("id 不合法");
  try {
    const participants = await listTripParticipantsAdmin(id);
    return NextResponse.json({ participants });
  } catch (e) {
    return serverError(e, "查询参与者");
  }
}
