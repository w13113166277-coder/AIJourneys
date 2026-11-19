import { NextResponse } from "next/server";
import { recommendGatherPoints } from "@/server/amap-service";

/**
 * GET /api/search/gather-around?lat=&lng=&radius=
 * 用户端「发起旅行 → 选择集合点」：按当前位置（GCJ-02）周边推荐适合碰头的地点，
 * 偏好交通节点（地铁/公交/停车场）→ 景区入口/游客中心 → 广场地标，按距离升序。
 * - 已配置 Key：{ configured: true, results: [{ name, address, city, district, lat, lng, distance_m }] }
 * - 未配置 Key：{ configured: false, results: [] }（前端隐藏推荐区，保留搜索/点图选点）
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const radiusRaw = Number(searchParams.get("radius") ?? "1500");

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json(
      { error: "坐标不合法", fields: { lat: "required", lng: "required" } },
      { status: 400 },
    );
  }
  // 中国大陆大致经纬度范围（73°E~136°E, 3°N~54°N）
  if (lng < 73 || lng > 136 || lat < 3 || lat > 54) {
    return NextResponse.json({ error: "坐标超出服务范围" }, { status: 400 });
  }
  const radius = Math.min(Math.max(Number.isFinite(radiusRaw) ? radiusRaw : 1500, 200), 5000);

  try {
    const pois = await recommendGatherPoints(lng, lat, radius, 10);
    return NextResponse.json({
      configured: true,
      results: pois.map((p) => ({
        name: p.name,
        address: p.address,
        city: p.city,
        district: p.district,
        lat: p.location.lat,
        lng: p.location.lng,
        distance_m: Math.round(p.distance),
      })),
    });
  } catch (err) {
    if ((err as { code?: string }).code === "AMAP_NOT_CONFIGURED") {
      return NextResponse.json({ configured: false, results: [] });
    }
    console.error("[api/search/gather-around]", err);
    return NextResponse.json({ error: "集合点推荐服务暂时不可用" }, { status: 502 });
  }
}
