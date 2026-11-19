/**
 * POST /api/trips/:id/review — 对旅行关联攻略评价（需登录，仅参与者，可改评）
 * body: { rating: "good" | "neutral" | "bad" }
 */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { submitReview, ReviewError } from "@/server/reviews-repo";
import { REVIEW_SCORES } from "@/lib/level";
import type { ReviewRatingValue } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "无效的旅行 ID" }, { status: 400 });
  }

  let body: { rating?: unknown };
  try {
    body = (await request.json()) as { rating?: unknown };
  } catch {
    return NextResponse.json({ error: "请求体格式错误" }, { status: 400 });
  }
  const rating = body.rating;
  if (typeof rating !== "string" || !(rating in REVIEW_SCORES)) {
    return NextResponse.json(
      { error: "评价类型无效", code: "INVALID_RATING", fields: { rating: "good | neutral | bad" } },
      { status: 400 },
    );
  }

  try {
    const result = await submitReview(user, tripId, rating as ReviewRatingValue);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ReviewError) {
      const status =
        err.code === "TRIP_NOT_FOUND" ? 404 : err.code === "NOT_PARTICIPANT" ? 403 : 400;
      return NextResponse.json({ error: err.message, code: err.code }, { status });
    }
    console.error("[review] submit failed:", err);
    return NextResponse.json({ error: "评价失败，请稍后重试" }, { status: 500 });
  }
}
