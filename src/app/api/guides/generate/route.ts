import { NextResponse } from "next/server";
import { z } from "zod";
import { getPoiRow } from "@/server/pois-repo";
import { generateGuide } from "@/server/guides-service";
import { FlyaiConfigError, FlyaiRemoteError } from "@/server/flyai-service";
import { BailianConfigError, BailianRemoteError } from "@/server/bailian-service";
import { GUIDE_TAG_KEYS } from "@/lib/guide-tags";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({
  poi_id: z.number().int().positive(),
  travel_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD"),
  days: z.number().int().min(1, "至少 1 天").max(10, "最多 10 天"),
  budget: z.number().int().min(0).max(1_000_000).nullish(),
  tags: z.array(z.enum(GUIDE_TAG_KEYS as [string, ...string[]])).max(3, "最多选 3 个偏好").optional(),
});

/**
 * POST /api/guides/generate 生成 AI 攻略（不落库，无需登录）
 * body: { poi_id, travel_date, days, budget? }
 */
export async function POST(request: Request) {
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

  const poi = await getPoiRow(body.poi_id);
  if (!poi) {
    return NextResponse.json({ error: "游玩点不存在" }, { status: 404 });
  }

  try {
    const guide = await generateGuide(poi, {
      travelDate: body.travel_date,
      days: body.days,
      budget: body.budget ?? null,
      tags: body.tags,
    });
    return NextResponse.json(guide);
  } catch (err) {
    if (err instanceof BailianConfigError) {
      return NextResponse.json({ error: "AI 攻略功能暂未开放" }, { status: 200 });
    }
    if (err instanceof BailianRemoteError) {
      console.error("[guides/generate] 百炼错误:", err.status, err.message);
      return NextResponse.json({ error: "AI 攻略生成失败，请稍后重试" }, { status: 502 });
    }
    if (err instanceof FlyaiConfigError) {
      return NextResponse.json({ error: "AI 攻略功能暂未开放" }, { status: 200 });
    }
    if (err instanceof FlyaiRemoteError) {
      console.error("[guides/generate] 远程错误:", err.rpcCode, err.message);
      return NextResponse.json({ error: "AI 攻略生成失败，请稍后重试" }, { status: 502 });
    }
    console.error("[guides/generate]", err);
    return NextResponse.json({ error: "AI 攻略生成失败，请稍后重试" }, { status: 500 });
  }
}
