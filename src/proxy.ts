import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, checkAdminSessionToken } from "@/server/admin-auth-edge";

const LOGIN_PAGE = "/admin/login";
// 登录页与登录相关公开接口放行（含开发模式一键登录 /auth/dev-login、登录配置 /auth/config）
const PUBLIC_PATHS = new Set<string>([
  LOGIN_PAGE,
  "/admin/api/auth/login",
  "/admin/api/auth/dev-login",
  "/admin/api/auth/config",
]);

/**
 * 管理后台访问保护：
 * - /admin 页面未登录 → 302 到登录页
 * - /admin/api/* 未登录 → 401 JSON
 * - 登录页/登录接口放行
 */
export async function proxy(req: NextRequest): Promise<NextResponse> {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  const token = req.cookies.get(ADMIN_COOKIE)?.value;
  const session = token ? await checkAdminSessionToken(token) : null;

  if (session) {
    const res = NextResponse.next();
    res.headers.set("x-admin-user", session.username);
    return res;
  }

  if (pathname.startsWith("/admin/api/")) {
    return NextResponse.json(
      { error: "未登录或会话已过期", code: "ADMIN_AUTH_REQUIRED" },
      { status: 401 },
    );
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = LOGIN_PAGE;
  loginUrl.search = pathname === "/admin" ? "" : `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
