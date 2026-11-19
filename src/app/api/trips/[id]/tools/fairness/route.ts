import { NextResponse } from "next/server";
import { computeTripFairness } from "@/server/trip-fairness";
import { requireTripParticipant } from "../_shared";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/trips/:id/tools/fairness — 公平会合点：各成员到集合点耗时比较（仅参与者） */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }
  const auth = await requireTripParticipant(tripId);
  if (!auth.ok) return auth.response;
  const result = await computeTripFairness(tripId);
  if (!result) return NextResponse.json({ error: "旅行不存在" }, { status: 404 });
  return NextResponse.json(result);
}