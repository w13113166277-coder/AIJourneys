import { NextResponse } from "next/server";
import { getAmapConfig } from "@/server/settings-repo";

export const runtime = "nodejs";

/**
 * 用户端地图配置（公开）：仅返回前端 JS API 需要的 Key 与安全密钥。
 * 未配置高德 Key 时 enabled:false，前端展示降级提示。
 */
export async function GET(): Promise<NextResponse> {
  const amap = await getAmapConfig();
  return NextResponse.json({
    provider: "amap",
    enabled: Boolean(amap.jsKey),
    key: amap.jsKey,
    securityCode: amap.securityCode,
  });
}
