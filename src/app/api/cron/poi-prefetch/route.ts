import { NextResponse } from "next/server";
import { prefetchAllCities } from "@/server/pois-service";

export const dynamic = "force-dynamic";

/**
 * GET /api/cron/poi-prefetch
 * 每周预拉取所有地区的游玩点（跳过 7 天内已新鲜的，减少飞猪调用）。
 * - 配置了 CRON_SECRET 时必须带 ?secret= 或 x-cron-secret 匹配；
 * - 未配置时允许内部/本地调用。
 * 建议外部调度器（如 Windows 计划任务 / cron）每周调用一次。
 */
export async function GET(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const url = new URL(request.url);
    const provided = request.headers.get("x-cron-secret") ?? url.searchParams.get("secret");
    if (provided !== secret) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }
  const results = await prefetchAllCities(false);
  const pulled = results.filter((r) => !r.skipped && r.saved > 0).length;
  return NextResponse.json({ ok: true, total: results.length, pulled });
}
