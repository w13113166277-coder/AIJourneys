import { NextResponse, type NextRequest } from "next/server";
import { loginAdmin } from "@/server/admin-auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: { username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求格式不正确" }, { status: 400 });
  }
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) {
    return NextResponse.json({ error: "请输入账号和密码" }, { status: 400 });
  }

  try {
    const ok = await loginAdmin(username, password, request.headers.get("user-agent"));
    if (!ok) return NextResponse.json({ error: "账号或密码不正确" }, { status: 401 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[admin login]", e);
    return NextResponse.json({ error: "登录失败，请稍后重试" }, { status: 500 });
  }
}
