/**
 * PATCH /api/me/guides/:id — 编辑自己的攻略（标题/内容/日期/天数/预算/公开性）
 * DELETE /api/me/guides/:id — 删除自己的攻略（既有）
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { updateGuide, deleteMyGuide, getGuide, snapshotGuideVersion } from "@/server/guides-repo";

export const runtime = "nodejs";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const { id } = await ctx.params;
  const guideId = Number(id);
  if (!Number.isFinite(guideId)) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误", code: "BAD_JSON" }, { status: 400 });
  }
  if (body.title != null && (typeof body.title !== "string" || body.title.trim().length === 0 || body.title.length > 128)) {
    return NextResponse.json({ error: "标题需为 1-128 字", code: "BAD_TITLE" }, { status: 400 });
  }
  if (body.content != null && (typeof body.content !== "string" || body.content.trim().length === 0)) {
    return NextResponse.json({ error: "内容不能为空", code: "BAD_CONTENT" }, { status: 400 });
  }
  if (body.days != null) {
    const d = Number(body.days);
    if (!Number.isInteger(d) || d < 1 || d > 30) {
      return NextResponse.json({ error: "天数需为 1-30 的整数", code: "BAD_DAYS" }, { status: 400 });
    }
  }
  if (body.budget != null) {
    const b = Number(body.budget);
    if (!Number.isFinite(b) || b < 0 || b > 1000000) {
      return NextResponse.json({ error: "预算无效", code: "BAD_BUDGET" }, { status: 400 });
    }
  }

  // 标题/内容变化时先快照旧版本（手动编辑也纳入历史，可一键回退）
  if (typeof body.title === "string" || typeof body.content === "string") {
    const current = await getGuide(guideId, user.id);
    if (current && current.author?.id === user.id) {
      const titleChanged = typeof body.title === "string" && body.title.trim() !== current.title;
      const contentChanged = typeof body.content === "string" && body.content !== current.content;
      if (titleChanged || contentChanged) {
        await snapshotGuideVersion(guideId, "手动编辑");
      }
    }
  }

  const detail = await updateGuide(guideId, user.id, {
    title: typeof body.title === "string" ? body.title.trim() : undefined,
    content: typeof body.content === "string" ? body.content : undefined,
    travelDate: body.travel_date === null ? null : typeof body.travel_date === "string" ? body.travel_date : undefined,
    days: body.days != null ? Number(body.days) : undefined,
    budget: body.budget === null ? null : body.budget != null ? Number(body.budget) : undefined,
    isPublic: typeof body.is_public === "boolean" ? body.is_public : undefined,
  });
  if (!detail) return NextResponse.json({ error: "攻略不存在或无权限", code: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ guide: detail });
}

export async function DELETE(request: NextRequest, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  const { id } = await ctx.params;
  const guideId = Number(id);
  if (!Number.isFinite(guideId)) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });
  const ok = await deleteMyGuide(guideId, user.id);
  if (!ok) return NextResponse.json({ error: "攻略不存在或无权限", code: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
