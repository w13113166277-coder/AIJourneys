import { NextResponse } from "next/server";
import { isFlyaiConfigured } from "@/server/flyai-service";

export const dynamic = "force-dynamic";

/**
 * GET /api/flyai/config
 * 公开：仅返回是否已配置飞猪 AI（不下发任何密钥），前端据此决定是否展示推荐板块。
 */
export async function GET() {
  return NextResponse.json({ provider: "flyai", enabled: await isFlyaiConfigured() });
}
