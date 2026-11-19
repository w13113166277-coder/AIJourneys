import { NextResponse } from "next/server";
import { searchPoi } from "@/server/amap-service";

/**
 * GET /api/search/poi?q=关键词
 * 用户端「地点搜索定位」：代理高德 Web 服务 POI 搜索（Key 只存在服务端 app_settings）。
 * - 已配置 Key：{ configured: true, results: [{ name, address, city, district, lat, lng }] }（GCJ-02，最多 10 条）
 * - 未配置 Key：{ configured: false, results: [] }（前端据此提示管理员配置，不报错）
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  if (!q) {
    return NextResponse.json({ error: "请输入搜索关键词", fields: { q: "required" } }, { status: 400 });
  }
  if (q.length > 64) {
    return NextResponse.json({ error: "关键词太长了", fields: { q: "too_long" } }, { status: 400 });
  }

  try {
    const pois = await searchPoi(q);
    return NextResponse.json({
      configured: true,
      results: pois.slice(0, 10).map((p) => ({
        name: p.name,
        address: p.address,
        city: p.city,
        district: p.district,
        lat: p.location.lat,
        lng: p.location.lng,
      })),
    });
  } catch (err) {
    if ((err as { code?: string }).code === "AMAP_NOT_CONFIGURED") {
      return NextResponse.json({ configured: false, results: [] });
    }
    console.error("[api/search/poi]", err);
    return NextResponse.json({ error: "地点搜索服务暂时不可用" }, { status: 502 });
  }
}
