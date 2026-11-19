import { NextResponse } from "next/server";
import { requireAdmin } from "@/server/admin-api-utils";
import { prefetchAllCities } from "@/server/pois-service";

export const runtime = "nodejs";

/**
 * POST /admin/api/pois/prefetch
 * 拉取所有地区（默认热门城市 + 数据库已有城市）的全部游玩点入库。
 * 拉取耗时较长（数十城市 × 6 分类），采用后台异步执行、立即返回，
 * 完成后打印日志（docker logs aitravel-web 可查）。
 */
export async function POST(): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;

  void prefetchAllCities(true)
    .then((results) => {
      const pulled = results.filter((r) => !r.skipped && r.saved > 0).length;
      console.log(`[pois-prefetch] 全部地区预拉取完成：共 ${results.length} 个城市分类，实际拉取入库 ${pulled} 个`);
    })
    .catch((e) => console.error("[pois-prefetch] 预拉取异常:", e));

  return NextResponse.json({ ok: true, started: true });
}
