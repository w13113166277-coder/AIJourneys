import { NextResponse } from "next/server";
import { listOpenTrips } from "@/server/trips-repo";
import { getCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/trips?limit=50 —— 约伴广场（公开）
 * 跨游玩点的「可加入」旅行列表：open + 未过期，按出发日期升序；
 * 未登录也可浏览，登录时附带 joined / is_creator 状态。
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? "50") || 50, 1), 100);
    const user = await getCurrentUser();
    const items = await listOpenTrips(limit, user?.id ?? undefined);
    return NextResponse.json({ items });
  } catch (err) {
    console.error("[GET /api/trips]", err);
    return NextResponse.json({ error: "约伴广场加载失败，请稍后重试" }, { status: 500 });
  }
}
