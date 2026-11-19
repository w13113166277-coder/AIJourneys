import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { listMyGuides } from "@/server/guides-repo";

export const dynamic = "force-dynamic";

/** GET /api/me/guides 我的攻略（需登录） */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  const guides = await listMyGuides(user.id);
  return NextResponse.json({ guides });
}
