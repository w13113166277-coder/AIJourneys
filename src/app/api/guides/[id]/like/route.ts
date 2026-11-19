/**
 * POST   /api/guides/:id/like — 点赞攻略（需登录，幂等）
 * DELETE /api/guides/:id/like — 取消点赞（需登录，幂等）
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { likeGuide, unlikeGuide } from "@/server/guide-social-repo";

export const runtime = "nodejs";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const { id } = await ctx.params;
  const guideId = Number(id);
  if (!Number.isFinite(guideId)) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });
  const result = await likeGuide(user.id, guideId);
  return NextResponse.json(result);
}

export async function DELETE(request: NextRequest, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const { id } = await ctx.params;
  const guideId = Number(id);
  if (!Number.isFinite(guideId)) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });
  const result = await unlikeGuide(user.id, guideId);
  return NextResponse.json(result);
}
