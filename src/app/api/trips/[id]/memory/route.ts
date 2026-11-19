import { NextResponse } from "next/server";
import { requireTripParticipant } from "../tools/_shared";
import { getTripRow } from "@/server/trips-repo";
import { isBailianConfigured } from "@/server/bailian-service";
import { generateTripMemory } from "@/server/trip-memory-service";
import { chinaTodayStr } from "@/lib/date";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

interface Ctx {
  params: Promise<{ id: string }>;
}

/** POST /api/trips/:id/memory — 行后旅行回忆录（仅参与者；行程结束后才可生成） */
export async function POST(_request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  const guard = await requireTripParticipant(tripId);
  if (!guard.ok) return guard.response;

  const trip = await getTripRow(tripId);
  if (!trip) return NextResponse.json({ error: "旅行不存在" }, { status: 404 });
  const today = chinaTodayStr();
  if (trip.depart_date >= today) {
    return NextResponse.json({ error: "行程结束后才能生成回忆录", code: "TRIP_NOT_FINISHED" }, { status: 400 });
  }

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  try {
    const result = await generateTripMemory(tripId);
    if (!result) return NextResponse.json({ error: "旅行不存在" }, { status: 404 });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[trips/memory] 百炼失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "回忆录生成失败，请稍后重试" }, { status: 502 });
  }
}