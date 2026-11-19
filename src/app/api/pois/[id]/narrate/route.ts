import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { getPoiRow } from "@/server/pois-repo";
import { isBailianConfigured, visionText } from "@/server/bailian-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({
  image: z
    .string()
    .regex(/^data:image\/(jpeg|png|webp);base64,/, "仅支持 JPEG/PNG/WebP 图片")
    .max(2_800_000, "图片过大，请压缩后重试"),
});

const NARRATE_SYSTEM = [
  "你是景点拍照讲解导游，博学风趣且严谨。",
  "严格区分史实与传说：史实只写有把握的内容，不确定就标注「待考证」；传说民俗必须明确标注为民间说法，不当正史。",
  "不要编造历史事实、年代或人物。输出 markdown（以一级标题 # 开头），不要代码块包裹。",
].join("");

interface Ctx {
  params: Promise<{ id: string }>;
}

/** POST /api/pois/:id/narrate — 拍照 AI 讲解：识别照片主体 → 史实/传说/观赏建议（需登录） */
export async function POST(request: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "登录后才能使用拍照讲解", code: "AUTH_REQUIRED" }, { status: 401 });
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

  const poi = await getPoiRow(poiId);
  if (!poi) return NextResponse.json({ error: "游玩点不存在" }, { status: 404 });

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const prompt = [
    `用户在「${poi.name}」（${poi.city}）拍了这张照片。${poi.description ? `景点简介：${poi.description.slice(0, 200)}` : ""}`,
    "请写一份拍照讲解，结构：",
    "## 你拍到了什么 —— 识别照片主体（建筑/风景/文物/美食等），1-2 句描述；看不清就如实说明",
    "## 史实典故 —— 与主体相关的可考证历史背景/文化知识（200-400 字，只写有把握的，不确定标注「待考证」）",
    "## 传说轶事 —— 相关民间传说/轶事（100-300 字，明确标注为民间说法；没有则写「暂无相关传说」）",
    "## 观赏贴士 —— 1-2 条最佳观赏角度/时段/拍照建议",
    "若照片与该景点无关，温和指出并给出通用讲解。",
  ].join("\n");

  let markdown: string;
  try {
    markdown = await visionText({
      imageDataUrl: parsed.data.image,
      system: NARRATE_SYSTEM,
      prompt,
      maxTokens: 2000,
      timeoutMs: 90_000,
    });
  } catch (err) {
    console.error("[pois/narrate] 百炼视觉讲解失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "讲解生成失败，请稍后重试" }, { status: 502 });
  }
  const cleaned = markdown.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (cleaned.length < 20) {
    return NextResponse.json({ error: "AI 未返回有效讲解，请重试" }, { status: 502 });
  }
  return NextResponse.json({ markdown: cleaned });
}