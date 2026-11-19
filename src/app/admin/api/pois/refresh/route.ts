import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, badRequest, serverError } from "@/server/admin-api-utils";
import { refreshPoisAdmin } from "@/server/admin-repo";
import { isValidTab } from "@/lib/poi-categories";

export const runtime = "nodejs";

/** 手动从推荐源拉取某城市某分类的数据入库 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return badRequest("请求格式不正确");
  }
  const city = typeof body.city === "string" ? body.city.trim() : "";
  const tab = typeof body.tab === "string" && body.tab.trim() ? body.tab.trim() : "全部";
  if (!city) return badRequest("city 必填");
  if (!isValidTab(tab)) return badRequest("分类不合法");
  try {
    const refreshed = await refreshPoisAdmin(city, tab);
    return NextResponse.json({ ok: true, refreshed });
  } catch (e) {
    return serverError(e, "拉取数据");
  }
}
