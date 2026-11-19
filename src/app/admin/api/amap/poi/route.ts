import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, badRequest, serverError } from "@/server/admin-api-utils";
import { searchPoi } from "@/server/amap-service";

export const runtime = "nodejs";

/** 高德 POI 关键字搜索（服务端代理，使用后台配置的 Web 服务 Key） */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  const keywords = request.nextUrl.searchParams.get("keywords")?.trim() ?? "";
  const city = request.nextUrl.searchParams.get("city")?.trim() || undefined;
  if (!keywords) return badRequest("请输入搜索关键词");

  try {
    const pois = await searchPoi(keywords, city);
    return NextResponse.json({ pois });
  } catch (e) {
    if (e instanceof Error && (e as Error & { code?: string }).code === "AMAP_NOT_CONFIGURED") {
      return NextResponse.json({ error: "尚未配置高德 Web 服务 Key，请到系统配置填写", code: "AMAP_NOT_CONFIGURED" }, { status: 400 });
    }
    return serverError(e, "POI 搜索");
  }
}
