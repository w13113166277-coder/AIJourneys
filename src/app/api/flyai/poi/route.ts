import { NextResponse } from "next/server";
import {
  FlyaiConfigError,
  FlyaiRemoteError,
  FLYAI_POI_CATEGORIES,
  searchFlyaiPoi,
} from "@/server/flyai-service";

export const dynamic = "force-dynamic";

/**
 * GET /api/flyai/poi?city=杭州&keyword=西湖&category=自然风光&level=4
 * 服务端持 FLYAI_API_KEY 代理飞猪 MCP search-poi（密钥不下发浏览器），结果 10 分钟缓存。
 * - 未配置 Key：200 { configured:false, pois:[] }（前端优雅降级，不报错）
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const city = (searchParams.get("city") ?? "").trim();
  const keyword = (searchParams.get("keyword") ?? "").trim();
  const category = (searchParams.get("category") ?? "").trim();
  const levelRaw = (searchParams.get("level") ?? "").trim();

  if (!city) {
    return NextResponse.json({ error: "城市不能为空", fields: { city: "required" } }, { status: 400 });
  }
  if (city.length > 32 || keyword.length > 64) {
    return NextResponse.json({ error: "参数过长" }, { status: 400 });
  }
  if (category && !FLYAI_POI_CATEGORIES.includes(category as (typeof FLYAI_POI_CATEGORIES)[number])) {
    return NextResponse.json({ error: "不支持的分类" }, { status: 400 });
  }
  let poiLevel: number | undefined;
  if (levelRaw) {
    const n = Number(levelRaw);
    if (!Number.isInteger(n) || n < 1 || n > 5) {
      return NextResponse.json({ error: "星级需为 1-5 的整数" }, { status: 400 });
    }
    poiLevel = n;
  }

  try {
    const pois = await searchFlyaiPoi({ city, keyword, category, poiLevel });
    return NextResponse.json({ configured: true, city, count: pois.length, pois: pois.slice(0, 20) });
  } catch (err) {
    if (err instanceof FlyaiConfigError) {
      return NextResponse.json({ configured: false, city, count: 0, pois: [] });
    }
    console.error("[api/flyai/poi]", err);
    // 鉴权类错误细节只留在服务端日志，给终端用户统一友好文案
    const message =
      err instanceof FlyaiRemoteError && err.rpcCode !== -32001
        ? err.message
        : "飞猪推荐暂时不可用，请稍后重试";
    return NextResponse.json({ configured: true, error: message, pois: [] }, { status: 502 });
  }
}
