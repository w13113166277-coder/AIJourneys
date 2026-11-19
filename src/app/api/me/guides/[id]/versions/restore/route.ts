/**
 * POST /api/me/guides/:id/versions/restore — 一键回退到历史版本（仅作者）
 * 回退前自动快照当前内容（note=回退前自动备份），回退本身也可再回退
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { getGuide, restoreGuideVersion } from "@/server/guides-repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  version_id: z.number().int().positive(),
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
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }

  const guide = await getGuide(guideId, user.id);
  if (!guide || guide.author?.id !== user.id) {
    return NextResponse.json({ error: "攻略不存在或无权限", code: "NOT_FOUND" }, { status: 404 });
  }
  const detail = await restoreGuideVersion(guideId, user.id, parsed.data.version_id);
  if (!detail) return NextResponse.json({ error: "历史版本不存在", code: "VERSION_NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ guide: detail });
}