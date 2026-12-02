import { NextResponse } from "next/server";
import { requireTripParticipant } from "../tools/_shared";
import { getTripRow } from "@/server/trips-repo";
import { isBailianConfigured } from "@/server/bailian-service";
import { generateTripMemory, type TripMemoryStats } from "@/server/trip-memory-service";
import { getTripMemory, saveTripMemory } from "@/server/trip-memory-repo";
import { chinaTodayStr } from "@/lib/date";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

interface Ctx {
  params: Promise<{ id: string }>;
}

function parseTripId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** GET /api/trips/:id/memory — 读取已保存的回忆录（仅参与者；未保存返回 null） */
export async function GET(_request: Request, ctx: Ctx) {
  const tripId = parseTripId((await ctx.params).id);
  if (tripId == null) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  const guard = await requireTripParticipant(tripId);
  if (!guard.ok) return guard.response;

  const memory = await getTripMemory(tripId);
  return NextResponse.json({ memory });
}

/**
 * POST /api/trips/:id/memory — 行后旅行回忆录生成（仅参与者；行程结束后才可生成）
 * 生成结果不落库，用户点「保存回忆录」后通过 PUT 保存。
 */
export async function POST(_request: Request, ctx: Ctx) {
  const tripId = parseTripId((await ctx.params).id);
  if (tripId == null) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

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

/**
 * PUT /api/trips/:id/memory — 保存/覆盖回忆录（仅参与者；行程结束后才可保存）
 * body: { title, markdown, stats? }；同一旅行只保留一份，重复保存即覆盖。
 */
export async function PUT(request: Request, ctx: Ctx) {
  const tripId = parseTripId((await ctx.params).id);
  if (tripId == null) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  const guard = await requireTripParticipant(tripId);
  if (!guard.ok) return guard.response;

  const trip = await getTripRow(tripId);
  if (!trip) return NextResponse.json({ error: "旅行不存在" }, { status: 404 });
  if (trip.depart_date >= chinaTodayStr()) {
    return NextResponse.json({ error: "行程结束后才能保存回忆录", code: "TRIP_NOT_FINISHED" }, { status: 400 });
  }

  let body: { title?: unknown; markdown?: unknown; stats?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "参数错误", code: "BAD_JSON" }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const markdown = typeof body.markdown === "string" ? body.markdown.trim() : "";
  if (!title || title.length > 200) {
    return NextResponse.json({ error: "标题需为 1-200 字", code: "BAD_TITLE" }, { status: 400 });
  }
  if (markdown.length < 10 || markdown.length > 40000) {
    return NextResponse.json({ error: "回忆录内容长度不合法", code: "BAD_CONTENT" }, { status: 400 });
  }
  if (body.stats != null && (typeof body.stats !== "object" || Array.isArray(body.stats))) {
    return NextResponse.json({ error: "统计数据格式错误", code: "BAD_STATS" }, { status: 400 });
  }

  try {
    const memory = await saveTripMemory(tripId, guard.userId, {
      title,
      markdown,
      stats: (body.stats as TripMemoryStats | undefined) ?? null,
    });
    return NextResponse.json({ memory });
  } catch (err) {
    console.error("[trips/memory] 保存失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "回忆录保存失败，请稍后重试" }, { status: 500 });
  }
}
