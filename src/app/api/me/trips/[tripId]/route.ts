import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { leaveTrip, linkTripGuide } from "@/server/trips-repo";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  guide_id: z.number().int().positive(),
});

/** PATCH /api/me/trips/:tripId 为旅行关联攻略（仅发起人；发起后自动生成的 AI 攻略挂接） */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ tripId: string }> },
) {
  const { tripId: raw } = await params;
  const tripId = Number(raw);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "参数不合法", fields: parsed.error.flatten().fieldErrors }, { status: 400 });
  }

  try {
    const result = await linkTripGuide(tripId, user.id, parsed.data.guide_id);
    if (!result.ok) {
      if (result.code === "TRIP_NOT_FOUND") {
        return NextResponse.json({ error: "旅行不存在", code: result.code }, { status: 404 });
      }
      if (result.code === "NOT_CREATOR") {
        return NextResponse.json({ error: "只有发起人可以关联攻略", code: result.code }, { status: 403 });
      }
      return NextResponse.json({ error: "攻略不存在或不属于该游玩点", code: result.code }, { status: 400 });
    }
    return NextResponse.json({ linked: true });
  } catch (err) {
    console.error("[api/me/trips/:tripId PATCH]", err);
    return NextResponse.json({ error: "关联攻略失败，请稍后重试" }, { status: 500 });
  }
}

/** DELETE /api/me/trips/:tripId 取消报名（旅行 0 人时级联删除） */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ tripId: string }> },
) {
  const { tripId: raw } = await params;
  const tripId = Number(raw);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  }

  const result = await leaveTrip(user.id, tripId);
  if (!result.left) {
    return NextResponse.json({ error: "你未参加该旅行" }, { status: 404 });
  }
  return NextResponse.json({ left: true, trip_deleted: result.tripDeleted });
}
