import { NextResponse } from "next/server";
import { getNearbyPois } from "@/server/pois-service";
import { isValidTab, DEFAULT_TAB } from "@/lib/poi-categories";

export const dynamic = "force-dynamic";

/**
 * GET /api/pois?lat=&lng=&city=&tab=
 * 位置 → 推荐 → 入库闭环：按定位/搜索城市返回 DB 中的飞猪推荐游玩点（距离升序）。
 * 数据过期时服务端自动向飞猪拉取并 upsert 入库。
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const latRaw = searchParams.get("lat");
  const lngRaw = searchParams.get("lng");
  const city = (searchParams.get("city") ?? "").trim();
  const tab = (searchParams.get("tab") ?? "").trim() || DEFAULT_TAB;

  if (!isValidTab(tab)) {
    return NextResponse.json({ error: "不支持的分类" }, { status: 400 });
  }
  if (city.length > 32) {
    return NextResponse.json({ error: "城市名过长" }, { status: 400 });
  }

  let origin: { lat: number; lng: number } | null = null;
  if (latRaw && lngRaw) {
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return NextResponse.json({ error: "坐标不合法" }, { status: 400 });
    }
    origin = { lat, lng };
  }

  try {
    const result = await getNearbyPois({ origin, city: city || null, tab });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[api/pois]", err);
    return NextResponse.json({ error: "获取游玩点失败，请稍后重试" }, { status: 500 });
  }
}
