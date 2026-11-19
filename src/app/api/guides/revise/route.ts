import { NextResponse } from "next/server";
import { z } from "zod";
import { isBailianConfigured } from "@/server/bailian-service";
import { reviseGuideMarkdown } from "@/server/guides-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({
  markdown: z.string().min(10, "攻略内容过短").max(30000, "攻略内容过长"),
  instruction: z.string().trim().min(1, "请说明修改要求").max(300, "修改要求最多 300 字"),
});

/** POST /api/guides/revise — 对话式修改攻略（自然语言指令局部重写，返回完整新 markdown；保存前使用，无历史快照） */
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
  const { markdown, instruction } = parsed.data;

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  try {
    const result = await reviseGuideMarkdown(markdown, instruction);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[guides/revise] 百炼失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "AI 修改失败，请稍后重试" }, { status: 502 });
  }
}