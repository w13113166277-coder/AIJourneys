import { NextResponse } from "next/server";
import { z } from "zod";
import { getTripRow, type TripRow } from "@/server/trips-repo";
import { updateTripActualCost, updateTripBudget } from "@/server/trip-tools-repo";
import { requireTripParticipant } from "../_shared";

export const dynamic = "force-dynamic";

/** GET /api/trips/:id/tools/budget 预算与实际花费 */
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
  const trip = (await getTripRow(tripId)) as TripRow | null;
  return NextResponse.json({
    budget: trip?.budget ?? null,
    actual_cost: trip?.actual_cost ?? null,
  });
}

const patchSchema = z.object({
  budget: z.coerce.number().int("预算为整数元").min(0).max(100_000_000).nullable().optional(),
  actual_cost: z.coerce.number().int("花费为整数元").min(0).max(100_000_000).nullable().optional(),
});

/** PATCH 更新预算/实际花费（null 清空；仅参与者） */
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

  const raw = await request.json().catch(() => null);
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数不合法" }, { status: 400 });
  }
  const { budget, actual_cost: actualCost } = parsed.data;
  if (budget !== undefined) {
    const ok = await updateTripBudget(tripId, budget);
    if (!ok) return NextResponse.json({ error: "保存失败" }, { status: 500 });
  }
  if (actualCost !== undefined) {
    const ok = await updateTripActualCost(tripId, actualCost);
    if (!ok) return NextResponse.json({ error: "保存失败" }, { status: 500 });
  }
  const trip = (await getTripRow(tripId)) as TripRow | null;
  return NextResponse.json({
    success: true,
    budget: trip?.budget ?? null,
    actual_cost: trip?.actual_cost ?? null,
  });
}
