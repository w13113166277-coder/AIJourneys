/**
 * GET /api/me/guides/:id/versions — 攻略历史版本列表（仅作者，最新在前，最多 20 条）
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getGuide, listGuideVersions } from "@/server/guides-repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const { id } = await ctx.params;
  const guideId = Number(id);
  if (!Number.isFinite(guideId)) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  const guide = await getGuide(guideId, user.id);
  if (!guide || guide.author?.id !== user.id) {
    return NextResponse.json({ error: "攻略不存在或无权限", code: "NOT_FOUND" }, { status: 404 });
  }
  const items = await listGuideVersions(guideId);
  return NextResponse.json({ items });
}