import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { isBailianConfigured, BailianRemoteError } from "@/server/bailian-service";
import { guideFromInspiration } from "@/server/inspiration-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const bodySchema = z.object({
  /** 客户端压缩后的图片 dataUrl（jpeg/png/webp，≤2MB base64） */
  image: z
    .string()
    .regex(/^data:image\/(jpeg|png|webp);base64,/, "仅支持 JPEG/PNG/WebP 图片")
    .max(2_800_000, "图片过大，请压缩后重试"),
  days: z.number().int().min(1).max(10).default(2),
  budget: z.number().int().min(0).max(1_000_000).nullish(),
});

/** POST /api/guides/from-inspiration — 灵感图变主题攻略（审美解构→匹配游玩点→主题攻略；需登录） */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "登录后才能使用灵感图生成", code: "AUTH_REQUIRED" }, { status: 401 });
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
  const body = parsed.data;

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  try {
    const result = await guideFromInspiration(body.image, { days: body.days, budget: body.budget ?? null });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof BailianRemoteError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    console.error("[guides/from-inspiration]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "灵感攻略生成失败，请稍后重试" }, { status: 502 });
  }
}