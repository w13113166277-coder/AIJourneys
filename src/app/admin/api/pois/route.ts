import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, serverError } from "@/server/admin-api-utils";
import { listPoisAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    const sp = request.nextUrl.searchParams;
    const result = await listPoisAdmin({
      page: Number(sp.get("page") ?? 1),
      pageSize: Number(sp.get("pageSize") ?? 20),
      q: sp.get("q")?.trim() || undefined,
      tab: sp.get("tab")?.trim() || undefined,
      city: sp.get("city")?.trim() || undefined,
    });
    return NextResponse.json(result);
  } catch (e) {
    return serverError(e, "查询游玩点");
  }
}
