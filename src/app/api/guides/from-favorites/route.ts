import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { isBailianConfigured, BailianRemoteError } from "@/server/bailian-service";
import { generateGuideFromPois } from "@/server/guides-service";
import { listFavoriteIds, getPoiRow, type PoiRow } from "@/server/pois-repo";
import { chinaDateAfter } from "@/lib/date";
import { GUIDE_TAG_KEYS } from "@/lib/guide-tags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 150;

const bodySchema = z.object({
  /** 选中的收藏游玩点 id（缺省=全部收藏）；仅接受本人收藏内的点 */
  poi_ids: z.array(z.number().int().positive()).max(20).optional(),
  days: z.number().int().min(1).max(10).default(2),
  budget: z.number().int().min(0).max(1_000_000).nullish(),
  travel_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD").optional(),
  tags: z.array(z.string().refine((s) => (GUIDE_TAG_KEYS as string[]).includes(s), "不支持的出行场景").max(20)).max(3).optional(),
});

/** POST /api/guides/from-favorites — 收藏夹一键成行（多个收藏点 AI 串联多日行程；需登录） */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "登录后才能使用收藏夹生成行程", code: "AUTH_REQUIRED" }, { status: 401 });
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

  const favIds = await listFavoriteIds(user.id);
  if (favIds.length === 0) {
    return NextResponse.json({ error: "还没有收藏游玩点，先去收藏几个心动的地方吧", code: "NO_FAVORITES" }, { status: 400 });
  }
  const selected = body.poi_ids?.length ? body.poi_ids.filter((id) => favIds.includes(id)) : favIds;
  if (selected.length === 0) {
    return NextResponse.json({ error: "所选游玩点不在你的收藏中", code: "NO_FAVORITES" }, { status: 400 });
  }

  const rows: PoiRow[] = [];
  for (const id of selected.slice(0, 12)) {
    const row = await getPoiRow(id);
    if (row) rows.push(row);
  }
  if (rows.length === 0) {
    return NextResponse.json({ error: "收藏的游玩点已不存在，请刷新后重试", code: "NO_FAVORITES" }, { status: 400 });
  }

  const travelDate = body.travel_date ?? chinaDateAfter(7);

  try {
    const result = await generateGuideFromPois(rows, {
      travelDate,
      days: body.days,
      budget: body.budget ?? null,
      tags: body.tags,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof BailianRemoteError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    console.error("[guides/from-favorites]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "收藏行程生成失败，请稍后重试" }, { status: 502 });
  }
}