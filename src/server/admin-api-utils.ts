import { NextResponse } from "next/server";
import { getAdminSession, type AdminSession } from "./admin-auth";

/** Route Handler 鉴权：返回会话或 401 响应（调用方判 null 即 return） */
export async function requireAdmin(): Promise<
  { session: AdminSession; error: null } | { session: null; error: NextResponse }
> {
  const session = await getAdminSession();
  if (!session) {
    return {
      session: null,
      error: NextResponse.json(
        { error: "未登录或会话已过期", code: "ADMIN_AUTH_REQUIRED" },
        { status: 401 },
      ),
    };
  }
  return { session, error: null };
}

export function badRequest(message: string, fields?: Record<string, string[]>): NextResponse {
  return NextResponse.json({ error: message, ...(fields ? { fields } : {}) }, { status: 400 });
}

export function serverError(e: unknown, label: string): NextResponse {
  console.error(`[admin ${label}]`, e);
  return NextResponse.json({ error: `${label}失败，请稍后重试` }, { status: 500 });
}
