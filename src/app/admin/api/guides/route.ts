import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, serverError } from "@/server/admin-api-utils";
import { listGuidesAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    const sp = request.nextUrl.searchParams;
    const result = await listGuidesAdmin({
      page: Number(sp.get("page") ?? 1),
      pageSize: Number(sp.get("pageSize") ?? 20),
      q: sp.get("q")?.trim() || undefined,
      status: (sp.get("status") as "active" | "removed" | null) || undefined,
      isPublic: sp.get("is_public") ? sp.get("is_public") === "true" : undefined,
      source: (sp.get("source") as "ai" | "custom" | null) || undefined,
      sort: (sp.get("sort") as "latest" | "score" | "likes" | "comments" | null) || undefined,
    });
    return NextResponse.json(result);
  } catch (e) {
    return serverError(e, "查询攻略");
  }
}
