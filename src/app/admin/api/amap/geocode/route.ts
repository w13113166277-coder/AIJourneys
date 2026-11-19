import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, badRequest, serverError } from "@/server/admin-api-utils";
import { geocodeAddress } from "@/server/amap-service";

export const runtime = "nodejs";

/** 地理编码：地址 → GCJ-02 坐标 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  const address = request.nextUrl.searchParams.get("address")?.trim() ?? "";
  const city = request.nextUrl.searchParams.get("city")?.trim() || undefined;
  if (!address) return badRequest("请输入地址");

  try {
    const result = await geocodeAddress(address, city);
    if (!result) return NextResponse.json({ result: null, message: "未匹配到坐标" });
    return NextResponse.json({ result });
  } catch (e) {
    if (e instanceof Error && (e as Error & { code?: string }).code === "AMAP_NOT_CONFIGURED") {
      return NextResponse.json({ error: "尚未配置高德 Web 服务 Key，请到系统配置填写", code: "AMAP_NOT_CONFIGURED" }, { status: 400 });
    }
    return serverError(e, "地理编码");
  }
}
