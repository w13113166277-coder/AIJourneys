import { NextResponse } from "next/server";
import { z } from "zod";
import { isBailianConfigured, BailianRemoteError } from "@/server/bailian-service";
import { generateStoryWalk } from "@/server/guides-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 150;

const bodySchema = z.object({
  city: z.string().trim().min(1, "请填写城市").max(64, "城市名过长"),
  theme: z.string().trim().max(40, "主题过长").optional(),
  days: z.number().int().min(1).max(3).default(1),
});

/** POST /api/guides/story-walk — 城市主题故事漫游（城市+主题→锚定库内游玩点→叙事漫游；匿名可用） */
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
  const body = parsed.data;

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  try {
    const result = await generateStoryWalk(body.city, body.theme?.trim() || "城市印象", body.days);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof BailianRemoteError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    console.error("[guides/story-walk]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "故事漫游生成失败，请稍后重试" }, { status: 502 });
  }
}