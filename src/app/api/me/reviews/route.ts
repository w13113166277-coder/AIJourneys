import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { listMyReviews } from "@/server/reviews-repo";

export const dynamic = "force-dynamic";

/** GET /api/me/reviews 我的评价（需登录） */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  const reviews = await listMyReviews(user.id);
  return NextResponse.json({ reviews });
}
