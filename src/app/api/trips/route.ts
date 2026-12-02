import { NextResponse } from "next/server";
import { listOpenTripCities, listOpenTrips } from "@/server/trips-repo";
import { getCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/trips?limit=50&city=杭州&within=7|30&budget_max=500&min_seats=2&sort=date|newest
 * 约伴广场（公开）：跨游玩点的「可加入」旅行（open + 未过期 + 未满员），
 * 支持城市 / 出发时段 / 预算上限 / 剩余名额筛选与排序；未登录也可浏览。
 * 响应额外返回 cities（筛选城市选项）。
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? "50") || 50, 1), 100);

    const cityParam = (url.searchParams.get("city") ?? "").trim();
    const city = cityParam ? cityParam.slice(0, 32) : null;

    const withinParam = Number(url.searchParams.get("within"));
    const within: 7 | 30 | null = withinParam === 7 ? 7 : withinParam === 30 ? 30 : null;

    const budgetParam = Number(url.searchParams.get("budget_max"));
    const budgetMax =
      Number.isFinite(budgetParam) && budgetParam > 0 ? Math.min(Math.floor(budgetParam), 100000) : null;

    const seatsParam = Number(url.searchParams.get("min_seats"));
    const minSeats =
      Number.isFinite(seatsParam) && seatsParam >= 1 ? Math.min(Math.floor(seatsParam), 10) : null;

    const sortParam = url.searchParams.get("sort");
    const sort: "date" | "newest" = sortParam === "newest" ? "newest" : "date";

    const user = await getCurrentUser();
    const [items, cities] = await Promise.all([
      listOpenTrips(limit, user?.id ?? undefined, { city, withinDays: within, budgetMax, minSeats, sort }),
      listOpenTripCities(),
    ]);
    return NextResponse.json({ items, cities, filters: { city, within, budgetMax, minSeats, sort } });
  } catch (err) {
    console.error("[GET /api/trips]", err);
    return NextResponse.json({ error: "约伴广场加载失败，请稍后重试" }, { status: 500 });
  }
}
