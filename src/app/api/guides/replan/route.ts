import { NextResponse } from "next/server";
import { z } from "zod";
import { isBailianConfigured } from "@/server/bailian-service";
import { replanGuideMarkdown } from "@/server/guides-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({
  markdown: z.string().min(10, "攻略内容过短").max(30000, "攻略内容过长"),
  disruption: z.string().trim().min(1, "请描述遇到的突发状况").max(300, "突发状况最多 300 字"),
  from_day: z.number().int().min(1).max(30).nullish(),
  condition: z.string().trim().max(200, "当前约束最多 200 字").nullish(),
});

/** POST /api/guides/replan — 行程应急重排（行中突发一键重排剩余行程，返回完整新 markdown + 调整说明；匿名可用） */
export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数不合法" }, { status: 400 });
  }
  const { markdown, disruption, from_day, condition } = parsed.data;

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  try {
    const result = await replanGuideMarkdown(markdown, {
      disruption,
      fromDay: from_day ?? undefined,
      condition: condition ?? undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[guides/replan] 百炼失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "应急重排失败，请稍后重试" }, { status: 502 });
  }
}