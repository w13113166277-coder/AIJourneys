import { NextResponse } from "next/server";
import { requireAdmin, serverError } from "@/server/admin-api-utils";
import { getAdminStatsExt } from "@/server/admin-repo";

export const runtime = "nodejs";

/** GET /admin/api/stats/overview 仪表盘增强统计（核心指标+7天趋势） */
export async function GET(): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    return NextResponse.json({ stats: await getAdminStatsExt() });
  } catch (e) {
    return serverError(e, "获取概览统计");
  }
}
