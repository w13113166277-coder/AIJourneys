import { NextResponse } from "next/server";
import { getCurrentUser, SESSION_COOKIE } from "@/server/auth";
import { deleteUserAccount } from "@/server/users-repo";

export const dynamic = "force-dynamic";

/** DELETE /api/me/account 注销账号（需登录，删除全部个人数据 + 退出） */
export async function DELETE(): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
    }
    await deleteUserAccount(user.id);

    // 会话已随用户级联删除，仅需清 cookie
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(SESSION_COOKIE);
    return res;
  } catch (err) {
    console.error("[DELETE /api/me/account]", err);
    return NextResponse.json({ error: "注销失败，请稍后重试" }, { status: 500 });
  }
}
