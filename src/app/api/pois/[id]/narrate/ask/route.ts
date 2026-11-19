import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { getPoiRow } from "@/server/pois-repo";
import { chatText, isBailianConfigured } from "@/server/bailian-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

const bodySchema = z.object({
  question: z.string().trim().min(1, "请输入追问内容").max(300, "追问最多 300 字"),
  context: z.string().max(8000, "讲解内容过长").nullish(),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(2000) }))
    .max(6, "对话历史过长")
    .nullish(),
});

const ASK_SYSTEM = [
  "你是景点现场讲解导游的追问助手。用户刚听了一段拍照讲解，现在继续追问。",
  "请基于讲解内容与景点背景，准确、口语化地回答：严格区分史实与传说（史实只写有把握的，不确定标注「待考证」；传说民俗明确标注为民间说法）；",
  "不编造历史事实、年代或人物，不知道就如实说明；回答简洁聚焦（≤300 字），可用 markdown 列表，不要重复整段讲解。",
].join("");

interface Ctx {
  params: Promise<{ id: string }>;
}

/** POST /api/pois/:id/narrate/ask — 拍照讲解现场追问（需登录；基于讲解上下文连续问答） */
export async function POST(request: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "登录后才能继续追问", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  const { id } = await ctx.params;
  const poiId = Number(id);
  if (!Number.isFinite(poiId)) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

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
  const { question, context, history } = parsed.data;

  const poi = await getPoiRow(poiId);
  if (!poi) return NextResponse.json({ error: "游玩点不存在" }, { status: 404 });

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const system = [
    ASK_SYSTEM,
    `当前景点：「${poi.name}」（${poi.city}）。`,
    context?.trim() ? `\n【本次拍照讲解内容（供参考）】\n${context.trim()}` : "",
  ].join("");

  let answer: string;
  try {
    answer = await chatText({
      messages: [
        { role: "system", content: system },
        ...(history ?? []),
        { role: "user", content: question },
      ],
      maxTokens: 800,
      timeoutMs: 60_000,
    });
  } catch (err) {
    console.error("[pois/narrate/ask] 百炼追问失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "追问回答失败，请稍后重试" }, { status: 502 });
  }
  const cleaned = answer.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (cleaned.length < 2) {
    return NextResponse.json({ error: "AI 未返回有效回答，请重试" }, { status: 502 });
  }
  return NextResponse.json({ answer: cleaned });
}