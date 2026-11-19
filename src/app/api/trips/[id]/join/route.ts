import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { bindPhone } from "@/server/users-repo";
import { joinTrip, TripJoinError } from "@/server/trips-repo";
import { realnameRequired } from "@/server/feature-flags";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  phone: z.string().trim().regex(/^1\d{10}$/, "手机号格式不正确").nullish(),
  confirmed_safety: z.boolean().nullish(),
});

/** POST /api/trips/:id/join 参加旅行（需登录，幂等；首次参加绑定手机号） */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录后再参加", code: "AUTH_REQUIRED" }, { status: 401 });
  }

  let json: unknown = {};
  try {
    json = await request.json();
  } catch {
    /* 允许空 body */
  }
  const parsed = bodySchema.safeParse(json ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "参数不合法" },
      { status: 400 },
    );
  }

  // 实名认证前置校验：未实名先引导认证（避免先绑定手机号再被实名拦截）
  // 注：本轮暂时关闭实名要求（realnameRequired()=false 时跳过；REALNAME_REQUIRED=true 恢复拦截）
  if (realnameRequired() && !user.real_name_verified) {
    return NextResponse.json(
      { error: "完成实名认证后才能参加旅行", code: "REALNAME_REQUIRED" },
      { status: 403 },
    );
  }

  // 安全提醒确认校验：参加前须主动确认安全提示（前端弹窗驱动）
  if (parsed.data.confirmed_safety !== true) {
    return NextResponse.json(
      { error: "请先阅读并确认出行安全提醒", code: "SAFETY_NOT_CONFIRMED" },
      { status: 400 },
    );
  }

  if (!user.phone) {
    const phone = parsed.data.phone;
    if (!phone) {
      return NextResponse.json(
        { error: "首次参加需要填写手机号，方便同行搭子联系你", code: "PHONE_REQUIRED", fields: { phone: "required" } },
        { status: 400 },
      );
    }
    await bindPhone(user.id, phone);
    user.phone = phone;
  }

  try {
    const { trip, alreadyJoined } = await joinTrip(user, tripId);
    return NextResponse.json({ trip, already_joined: alreadyJoined });
  } catch (err) {
    if (err instanceof TripJoinError) {
      const status = err.code === "TRIP_NOT_FOUND" ? 404 : err.code === "REALNAME_REQUIRED" ? 403 : 409;
      return NextResponse.json({ error: err.message, code: err.code }, { status });
    }
    console.error("[api/trips/:id/join]", err);
    return NextResponse.json({ error: "参加失败，请稍后重试" }, { status: 500 });
  }
}
