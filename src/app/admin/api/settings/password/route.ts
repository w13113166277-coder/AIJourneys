import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, badRequest } from "@/server/admin-api-utils";
import { changeAdminPassword, logoutAdmin } from "@/server/admin-auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  let body: { old_password?: unknown; new_password?: unknown };
  try {
    body = await request.json();
  } catch {
    return badRequest("请求格式不正确");
  }
  const oldPassword = typeof body.old_password === "string" ? body.old_password : "";
  const newPassword = typeof body.new_password === "string" ? body.new_password : "";
  if (!oldPassword || !newPassword) return badRequest("请填写原密码和新密码");

  const result = await changeAdminPassword(oldPassword, newPassword);
  if (!result.ok) return badRequest(result.error ?? "修改失败");

  // 修改密码后吊销当前会话，要求重新登录
  await logoutAdmin();
  return NextResponse.json({ ok: true });
}
