/**
 * GET  /api/guides/:id/comments — 攻略评论列表（公开，含一层回复）
 * POST /api/guides/:id/comments — 发表评论/回复（需登录，content 1-500 字，可选 parent_id）
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { listGuideComments, addGuideComment } from "@/server/guide-social-repo";

export const runtime = "nodejs";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const guideId = Number(id);
  if (!Number.isFinite(guideId)) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });
  const items = await listGuideComments(guideId);
  return NextResponse.json({ items, total: items.length });
}

export async function POST(request: NextRequest, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const { id } = await ctx.params;
  const guideId = Number(id);
  if (!Number.isFinite(guideId)) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  let body: { content?: unknown; parent_id?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误", code: "BAD_JSON" }, { status: 400 });
  }
  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content || content.length > 500) {
    return NextResponse.json({ error: "评论需为 1-500 字", code: "BAD_CONTENT" }, { status: 400 });
  }
  const parentId = body.parent_id != null ? Number(body.parent_id) : null;
  if (parentId != null && !Number.isFinite(parentId)) {
    return NextResponse.json({ error: "参数错误", code: "BAD_PARENT" }, { status: 400 });
  }

  try {
    const item = await addGuideComment(user, guideId, content, parentId);
    return NextResponse.json({ item });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "发表评论失败";
    return NextResponse.json({ error: msg, code: "COMMENT_FAILED" }, { status: 400 });
  }
}
