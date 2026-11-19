import { NextResponse } from "next/server";
import { z } from "zod";
import { setDeparturePoint } from "@/server/trips-repo";
import { requireTripParticipant } from "../tools/_shared";

export const dynamic = "force-dynamic";

const patchSchema = z
  .object({
    place_name: z.string().trim().min(1, "请填写出发点名称").max(120, "名称最多 120 字").nullable(),
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
  })
  .refine((v) => {
    const hasName = v.place_name !== null;
    const hasLat = v.lat !== null;
    const hasLng = v.lng !== null;
    const anyCoord = hasLat || hasLng;
    const bothCoord = hasLat && hasLng;
    // 要么三者全空（清空），要么三者齐全（设置），不允许只给部分坐标
    return (!hasName && !anyCoord) || (hasName && bothCoord);
  }, {
    message: "出发点名称与坐标须同时提供或同时清空",
  });

/** PATCH /api/trips/:id/departure — 设置/清空我的出发点（公平会合点助手；仅参与者） */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }
  const auth = await requireTripParticipant(tripId);
  if (!auth.ok) return auth.response;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数不合法" }, { status: 400 });
  }
  const { place_name, lat, lng } = parsed.data;
  const ok = await setDeparturePoint(
    tripId,
    auth.userId,
    place_name != null && lat != null && lng != null ? { name: place_name, lat, lng } : null,
  );
  if (!ok) return NextResponse.json({ error: "只有该旅行的参与者才能操作", code: "NOT_PARTICIPANT" }, { status: 403 });
  return NextResponse.json({ ok: true });
}