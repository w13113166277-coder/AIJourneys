import { NextResponse } from "next/server";
import { requireAdmin } from "@/server/admin-api-utils";
import { testBailianConnectivity } from "@/server/bailian-service";

export const runtime = "nodejs";

/** 百炼连通性测试：发一条最小对话请求验证 API Key 与模型可用性 */
export async function POST(): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  const result = await testBailianConnectivity();
  return NextResponse.json(result);
}