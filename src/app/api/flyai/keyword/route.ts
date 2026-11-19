import { NextResponse } from "next/server";
import { FlyaiConfigError, FlyaiRemoteError, keywordSearch } from "@/server/flyai-service";

export const dynamic = "force-dynamic";

/**
 * GET /api/flyai/keyword?q=杭州3日游
 * 服务端持 FLYAI_API_KEY 代理飞猪 MCP keyword-search（全域搜索），10 分钟缓存。
 * - 未配置 Key：200 { configured:false, items:[] }
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  if (!q) {
    return NextResponse.json({ error: "请输入搜索内容", fields: { q: "required" } }, { status: 400 });
  }
  if (q.length > 64) {
    return NextResponse.json({ error: "搜索内容太长了" }, { status: 400 });
  }

  try {
    const items = await keywordSearch(q);
    return NextResponse.json({ configured: true, count: items.length, items: items.slice(0, 20) });
  } catch (err) {
    if (err instanceof FlyaiConfigError) {
      return NextResponse.json({ configured: false, count: 0, items: [] });
    }
    console.error("[api/flyai/keyword]", err);
    // 鉴权类错误细节只留在服务端日志，给终端用户统一友好文案
    const message =
      err instanceof FlyaiRemoteError && err.rpcCode !== -32001
        ? err.message
        : "飞猪推荐暂时不可用，请稍后重试";
    return NextResponse.json({ configured: true, error: message, items: [] }, { status: 502 });
  }
}
