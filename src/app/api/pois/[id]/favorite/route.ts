import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { addFavorite, getPoiRow, removeFavorite } from "@/server/pois-repo";

export const dynamic = "force-dynamic";

async function parsePoiId(params: Promise<{ id: string }>): Promise<number | null> {
  const { id } = await params;
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** POST /api/pois/:id/favorite 收藏（幂等，需登录） */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const poiId = await parsePoiId(params);
  if (!poiId) return NextResponse.json({ error: "参数不合法" }, { status: 400 });

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录后再收藏", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  const poi = await getPoiRow(poiId);
  if (!poi) return NextResponse.json({ error: "游玩点不存在" }, { status: 404 });

  await addFavorite(user.id, poiId);
  return NextResponse.json({ favorited: true });
}

/** DELETE /api/pois/:id/favorite 取消收藏（需登录） */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const poiId = await parsePoiId(params);
  if (!poiId) return NextResponse.json({ error: "参数不合法" }, { status: 400 });

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  await removeFavorite(user.id, poiId);
  return NextResponse.json({ favorited: false });
}
