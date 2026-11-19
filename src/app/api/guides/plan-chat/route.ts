import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { isBailianConfigured, BailianRemoteError } from "@/server/bailian-service";
import { planChat } from "@/server/plan-chat-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

const bodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(2000),
      }),
    )
    .min(1, "对话不能为空")
    .max(20, "对话过长"),
});

/** POST /api/guides/plan-chat — AI 旅行管家多轮对话规划（收敛出行参数；需登录） */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "登录后才能使用 AI 旅行管家", code: "AUTH_REQUIRED" }, { status: 401 });
  }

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

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  try {
    const result = await planChat(parsed.data.messages);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof BailianRemoteError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    console.error("[guides/plan-chat]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "管家回复失败，请稍后重试" }, { status: 502 });
  }
}