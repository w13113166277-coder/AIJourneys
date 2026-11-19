import { NextResponse } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { isValidTab, DEFAULT_TAB, CUSTOM_TAB_KEY } from "@/lib/poi-categories";
import { haversineKm } from "@/lib/geo";

export const dynamic = "force-dynamic";

/**
 * GET /api/pois/overview?city=&tab=&lat=&lng=
 * 地图总览：当前城市全部推荐点 + 自定义点，不分页。
 * 与 /api/pois 的区别：不触发飞猪拉取闭环，只读 DB；始终并入 source=custom。
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const city = (searchParams.get("city") ?? "").trim();
  const tab = (searchParams.get("tab") ?? "").trim() || DEFAULT_TAB;
  const latRaw = searchParams.get("lat");
  const lngRaw = searchParams.get("lng");

  if (tab !== DEFAULT_TAB && !isValidTab(tab) && tab !== CUSTOM_TAB_KEY) {
    return NextResponse.json({ error: "不支持的分类" }, { status: 400 });
  }
  if (city.length > 32) {
    return NextResponse.json({ error: "城市名过长" }, { status: 400 });
  }

  let origin: { lat: number; lng: number } | null = null;
  if (latRaw && lngRaw) {
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      origin = { lat, lng };
    }
  }

  const client = getSupabaseClient();
  let query = client
    .from("pois")
    .select(
      "id, poi_id, name, category, category_tab, city, address, lat, lng, price, price_text, free, image, source, updated_at",
    )
    .not("lat", "is", null)
    .not("lng", "is", null);
  if (city) query = query.eq("city", city);
  // 全部 tab：推荐点（非自定义）+ 自定义点；具体 tab：对应分类 + 自定义点
  if (tab !== DEFAULT_TAB && tab !== CUSTOM_TAB_KEY) {
    query = query.or(`category_tab.eq.${tab},source.eq.custom`);
  }
  if (tab === CUSTOM_TAB_KEY) {
    query = query.eq("source", "custom");
  }
  query = query.limit(300).order("updated_at", { ascending: false });

  const { data, error } = await query;
  if (error) {
    console.error("[api/pois/overview]", error);
    return NextResponse.json({ error: "获取地图点位失败" }, { status: 500 });
  }

  const pois = (data ?? []).map((p) => {
    const lat = p.lat as number;
    const lng = p.lng as number;
    const distance = origin ? Math.round(haversineKm(origin, { lat, lng }) * 100) / 100 : null;
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      category_tab: p.category_tab,
      city: p.city,
      address: p.address,
      lat,
      lng,
      price: p.price,
      price_text: p.price_text,
      free: p.free,
      image: p.image,
      source: p.source,
      distance,
    };
  });

  return NextResponse.json({ pois, count: pois.length });
}
