import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { bindPhone, PhoneConflictError } from "@/server/users-repo";
import { getPoiRow } from "@/server/pois-repo";
import { createTrip, TripJoinError } from "@/server/trips-repo";
import { getGuide } from "@/server/guides-repo";
import { realnameRequired } from "@/server/feature-flags";
import { chinaTodayStr } from "@/lib/date";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  depart_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD"),
  max_people: z.number().int().min(2, "至少 2 人").max(50, "最多 50 人"),
  guide_id: z.number().int().positive().nullish(),
  title: z.string().trim().max(64).nullish(),
  note: z.string().trim().max(200).nullish(),
  phone: z.string().trim().regex(/^1\d{10}$/, "手机号格式不正确").nullish(),
  confirmed_safety: z.boolean().nullish(),
  gather_place_name: z.string({ error: "请选择集合点" }).trim().min(1, "请选择集合点").max(120),
  gather_lat: z.number({ error: "集合点坐标缺失" }).min(-90).max(90),
  gather_lng: z.number({ error: "集合点坐标缺失" }).min(-180).max(180),
  gather_at: z.string({ error: "请选择集合时间" }).min(1, "请选择集合时间").refine((v) => !Number.isNaN(Date.parse(v)), "集合时间格式不正确"),
  budget: z.number().int("预算为整数元").min(0).max(100_000_000).nullish(),
});

/**
 * POST /api/pois/:id/trips 发起旅行（需登录）
 * 首次发起需填手机号并绑定；同一（游玩点, 日期, 发起人）幂等。
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const poiId = Number(id);
  if (!Number.isInteger(poiId) || poiId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录后再发起旅行", code: "AUTH_REQUIRED" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "参数不合法", fields: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  const body = parsed.data;

  // 出发日期不能早于今天
  const today = chinaTodayStr();
  if (body.depart_date < today) {
    return NextResponse.json({ error: "出发日期不能早于今天" }, { status: 400 });
  }

  const poi = await getPoiRow(poiId);
  if (!poi) return NextResponse.json({ error: "游玩点不存在" }, { status: 404 });

  if (body.guide_id) {
    const guide = await getGuide(body.guide_id);
    if (!guide || guide.poi_id !== poiId) {
      return NextResponse.json({ error: "攻略不存在或不属于该游玩点" }, { status: 400 });
    }
  }

  // 实名认证前置校验：未实名先引导认证（避免先绑定手机号再被实名拦截）
  // 注：本轮暂时关闭实名要求（realnameRequired()=false 时跳过；REALNAME_REQUIRED=true 恢复拦截）
  if (realnameRequired() && !user.real_name_verified) {
    return NextResponse.json(
      { error: "完成实名认证后才能发起旅行", code: "REALNAME_REQUIRED" },
      { status: 403 },
    );
  }

  // 安全提醒确认校验：发起前须主动确认安全提示（前端弹窗驱动）
  if (body.confirmed_safety !== true) {
    return NextResponse.json(
      { error: "请先阅读并确认出行安全提醒", code: "SAFETY_NOT_CONFIRMED" },
      { status: 400 },
    );
  }

  // 手机号：每次必填（前端默认带入档案手机号）；与档案不同则绑定新号码（校验是否被其他账号占用）
  if (!body.phone) {
    return NextResponse.json(
      { error: "请填写手机号，方便搭子联系你", code: "PHONE_REQUIRED", fields: { phone: "required" } },
      { status: 400 },
    );
  }
  if (body.phone !== user.phone) {
    try {
      await bindPhone(user.id, body.phone);
      user.phone = body.phone;
    } catch (err) {
      // 手机号被其他账号占用 → 400 明确提示；其他异常（DB 故障等）交给外层 500
      if (err instanceof PhoneConflictError) {
        return NextResponse.json({ error: err.message, code: "PHONE_CONFLICT" }, { status: 400 });
      }
      throw err;
    }
  }

  try {
    const { trip, created } = await createTrip(user, poiId, {
      departDate: body.depart_date,
      maxPeople: body.max_people,
      guideId: body.guide_id ?? null,
      title: body.title ?? null,
      note: body.note ?? null,
      gatherPlaceName: body.gather_place_name,
      gatherLat: body.gather_lat,
      gatherLng: body.gather_lng,
      gatherAt: new Date(body.gather_at).toISOString(),
      budget: body.budget ?? null,
    });
    return NextResponse.json({ trip, created }, { status: created ? 201 : 200 });
  } catch (err) {
    if (err instanceof TripJoinError && err.code === "REALNAME_REQUIRED") {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 403 });
    }
    if (err instanceof TripJoinError && err.code === "TRIP_CREATE_BANNED") {
      return NextResponse.json(
        { error: err.message, code: err.code, banned_until: err.bannedUntil ?? null },
        { status: 403 },
      );
    }
    if (err instanceof TripJoinError && err.code === "TRIP_NOT_FOUND") {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("[api/pois/:id/trips]", err);
    return NextResponse.json({ error: "发起旅行失败，请稍后重试" }, { status: 500 });
  }
}
