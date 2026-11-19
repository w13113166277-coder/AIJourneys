import { NextResponse } from "next/server";
import { getPoiCard } from "@/server/pois-repo";
import { listTripsForPoi } from "@/server/trips-repo";
import { listGuidesForPoi } from "@/server/guides-repo";
import { getCurrentUser } from "@/server/auth";
import { listFavoriteIds } from "@/server/pois-repo";

export const dynamic = "force-dynamic";

/**
 * GET /api/pois/:id?lat=&lng=
 * 游玩点详情 + 旅行计划列表（含参与者预览/我是否已参加）+ 该点攻略列表
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const poiId = Number(id);
  if (!Number.isInteger(poiId) || poiId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const origin =
    Number.isFinite(lat) && Number.isFinite(lng) && searchParams.get("lat") && searchParams.get("lng")
      ? { lat, lng }
      : null;

  try {
    const user = await getCurrentUser();
    const [card, trips, guides] = await Promise.all([
      getPoiCard(poiId, origin),
      listTripsForPoi(poiId, user?.id),
      listGuidesForPoi(poiId),
    ]);
    if (!card) {
      return NextResponse.json({ error: "游玩点不存在" }, { status: 404 });
    }
    if (user) {
      const favIds = await listFavoriteIds(user.id);
      card.favorited = favIds.includes(poiId);
    }
    return NextResponse.json({ ...card, trips, guides });
  } catch (err) {
    console.error("[api/pois/:id]", err);
    return NextResponse.json({ error: "获取详情失败" }, { status: 500 });
  }
}
