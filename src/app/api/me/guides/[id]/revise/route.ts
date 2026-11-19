/**
 * POST /api/me/guides/:id/revise — AI 修改已保存攻略（仅作者）
 * 修改前自动快照旧版本到 guide_versions，支持历史查看与一键回退
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { getGuide, updateGuide, snapshotGuideVersion } from "@/server/guides-repo";
import { reviseGuideMarkdown } from "@/server/guides-service";
import { isBailianConfigured } from "@/server/bailian-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({
  instruction: z.string().trim().min(1, "请说明修改要求").max(300, "修改要求最多 300 字"),
});

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const { id } = await ctx.params;
  const guideId = Number(id);
  if (!Number.isFinite(guideId)) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON", code: "BAD_JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数不合法" }, { status: 400 });
  }
  const { instruction } = parsed.data;

  const guide = await getGuide(guideId, user.id);
  if (!guide || guide.author?.id !== user.id) {
    return NextResponse.json({ error: "攻略不存在或无权限", code: "NOT_FOUND" }, { status: 404 });
  }
  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  let result: { title: string; markdown: string };
  try {
    result = await reviseGuideMarkdown(guide.content, instruction);
  } catch (err) {
    console.error("[me/guides/revise] 百炼失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "AI 修改失败，请稍后重试" }, { status: 502 });
  }

  await snapshotGuideVersion(guideId, `AI 修改：${instruction.slice(0, 80)}`);
  const detail = await updateGuide(guideId, user.id, { title: result.title, content: result.markdown });
  if (!detail) return NextResponse.json({ error: "攻略不存在或无权限", code: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ guide: detail });
}