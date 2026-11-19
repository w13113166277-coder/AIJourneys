import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, serverError } from "@/server/admin-api-utils";
import { listTripsAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    const sp = request.nextUrl.searchParams;
    const scope = sp.get("scope");
    const result = await listTripsAdmin({
      page: Number(sp.get("page") ?? 1),
      pageSize: Number(sp.get("pageSize") ?? 20),
      scope: scope === "upcoming" || scope === "past" ? scope : undefined,
      status: (sp.get("status") as "open" | "closed" | null) || undefined,
    });
    return NextResponse.json(result);
  } catch (e) {
    return serverError(e, "查询旅行");
  }
}
