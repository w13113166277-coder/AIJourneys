import { NextResponse } from "next/server";
import { requireAdmin, serverError } from "@/server/admin-api-utils";
import { getAdminStats } from "@/server/admin-repo";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    return NextResponse.json({ stats: await getAdminStats() });
  } catch (e) {
    return serverError(e, "获取统计");
  }
}
