import { NextResponse } from "next/server";
import { z } from "zod";
import { getPoiRow } from "@/server/pois-repo";
import { generateGuidePlans } from "@/server/guides-service";
import { BailianConfigError, BailianRemoteError, isBailianConfigured } from "@/server/bailian-service";
import { FlyaiRemoteError } from "@/server/flyai-service";
import { GUIDE_TAG_KEYS } from "@/lib/guide-tags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const bodySchema = z.object({
  poi_id: z.number().int().positive(),
  travel_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD"),
  days: z.number().int().min(1, "至少 1 天").max(10, "最多 10 天"),
  budget: z.number().int().min(0).max(1_000_000).nullish(),
  tags: z.array(z.enum(GUIDE_TAG_KEYS as [string, ...string[]])).max(3, "最多选 3 个场景").optional(),
});

/**
 * POST /api/guides/generate-plans 三方案对比生成（省钱/舒适/享受 + 对比表 + 推荐，不落库，无需登录）
 * 仅百炼通道（结构化三档输出）；未配置 503 AI_NOT_CONFIGURED。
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

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const poi = await getPoiRow(body.poi_id);
  if (!poi) {
    return NextResponse.json({ error: "游玩点不存在" }, { status: 404 });
  }

  try {
    const result = await generateGuidePlans(poi, {
      travelDate: body.travel_date,
      days: body.days,
      budget: body.budget ?? null,
      tags: body.tags,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof BailianConfigError) {
      return NextResponse.json({ error: "AI 功能暂未开放", code: "AI_NOT_CONFIGURED" }, { status: 503 });
    }
    if (err instanceof BailianRemoteError) {
      console.error("[guides/generate-plans] 百炼错误:", err.status, err.message);
      return NextResponse.json({ error: "AI 三方案生成失败，请稍后重试" }, { status: 502 });
    }
    if (err instanceof FlyaiRemoteError) {
      console.error("[guides/generate-plans] 解析失败:", err.message);
      return NextResponse.json({ error: "AI 未返回有效方案，请重试" }, { status: 502 });
    }
    console.error("[guides/generate-plans]", err);
    return NextResponse.json({ error: "AI 三方案生成失败，请稍后重试" }, { status: 500 });
  }
}