import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { listFavorites } from "@/server/pois-repo";

export const dynamic = "force-dynamic";

/** GET /api/me/favorites?lat=&lng= 我的收藏（需登录） */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const origin =
    searchParams.get("lat") && searchParams.get("lng") && Number.isFinite(lat) && Number.isFinite(lng)
      ? { lat, lng }
      : null;

  const items = await listFavorites(user.id, origin);
  return NextResponse.json({ items, ids: items.map((i) => i.id) });
}
