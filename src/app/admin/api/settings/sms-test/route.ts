import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, badRequest } from "@/server/admin-api-utils";
import { testSmsConnectivity } from "@/server/sms-service";

export const runtime = "nodejs";

/** 短信连通性测试：向指定手机号发送一条测试验证码（ReturnVerifyCode，仅验证通道） */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  let body: { phone?: unknown };
  try {
    body = (await request.json()) as { phone?: unknown };
  } catch {
    return badRequest("请求格式不正确");
  }
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (!/^1\d{10}$/.test(phone)) return badRequest("请输入 11 位测试手机号");
  const result = await testSmsConnectivity(phone);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
