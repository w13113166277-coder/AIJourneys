/**
 * 游玩攻略 数据层（AI 生成 → 用户保存）
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import type { GuideDetail, GuideFilters, GuideSummary } from "@/lib/types";

interface GuideRow {
  id: number;
  poi_id: number;
  user_id: number;
  title: string;
  content: string;
  source: "ai" | "custom";
  score: number;
  travel_date: string | null;
  days: number;
  budget: number | null;
  is_public: boolean;
  like_count: number;
  comment_count: number;
  status: string;
  created_at: string;
}

interface GuideJoined extends GuideRow {
  users?: { id: number; nickname: string; avatar_url: string | null } | null;
  pois?: { id: number; name: string; image: string | null; city: string } | null;
}

function toSummary(row: GuideJoined): GuideSummary {
  return {
    id: row.id,
    poi_id: row.poi_id,
    title: row.title,
    source: row.source,
    score: row.score,
    travel_date: row.travel_date,
    days: row.days,
    budget: row.budget,
    created_at: row.created_at,
    author: row.users ?? null,
    poi_name: row.pois?.name,
    poi_image: row.pois?.image ?? null,
    poi_city: row.pois?.city,
    is_public: row.is_public,
    like_count: row.like_count,
    comment_count: row.comment_count,
    status: row.status,
  };
}

export interface CreateGuideInput {
  poiId: number;
  title: string;
  content: string;
  source?: "ai" | "custom";
  travelDate?: string | null;
  days: number;
  budget?: number | null;
  isPublic?: boolean;
}

export type GuideSort = "score" | "likes" | "latest";

export async function createGuide(userId: number, input: CreateGuideInput): Promise<GuideDetail> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("guides")
    .insert({
      poi_id: input.poiId,
      user_id: userId,
      title: input.title.slice(0, 128),
      content: input.content,
      source: input.source ?? "ai",
      travel_date: input.travelDate ?? null,
      days: input.days,
      budget: input.budget ?? null,
      is_public: input.isPublic ?? true,
    })
    .select("*, users (id, nickname, avatar_url), pois (id, name, image, city)")
    .single();
  if (error || !data) throw new Error(`保存攻略失败: ${error?.message ?? "未知"}`);
  const row = data as GuideJoined;
  return { ...toSummary(row), content: row.content };
}

/** 某游玩点下的公开攻略（评分降序优先，同分最新在前，最多 20 条） */
export async function listGuidesForPoi(poiId: number): Promise<GuideSummary[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("guides")
    .select("*, users (id, nickname, avatar_url)")
    .eq("poi_id", poiId)
    .eq("is_public", true)
    .eq("status", "active")
    .order("score", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(`查询攻略失败: ${error.message}`);
  return ((data ?? []) as GuideJoined[]).map(toSummary);
}

/** 全站公开攻略广场（sort=score 评分最高 / likes 点赞最多 / latest 最新），分页；登录时附带 liked 标记 */
export async function listRecommendedGuides(opts: {
  page: number;
  pageSize: number;
  sort?: GuideSort;
  viewerId?: number | null;
  /** 城市 / 天数 / 来源筛选（均可缺省） */
  filters?: Partial<GuideFilters>;
}): Promise<{
  items: GuideSummary[];
  total: number;
}> {
  const client = getSupabaseClient();
  const page = Math.max(1, Math.floor(opts.page) || 1);
  const pageSize = Math.min(20, Math.max(1, Math.floor(opts.pageSize) || 10));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const sort: GuideSort = opts.sort ?? "score";
  const orderColumn = sort === "likes" ? "like_count" : sort === "latest" ? "created_at" : "score";
  const filters = opts.filters ?? {};
  const city = filters.city?.trim() || null;

  // 城市属于 pois 表，先解析出 poi_id 再过滤攻略（PostgREST 对嵌套列过滤语义不直观）
  let poiIds: number[] | null = null;
  if (city) {
    const { data: poiRows, error: poiErr } = await client.from("pois").select("id").eq("city", city).limit(2000);
    if (poiErr) throw new Error(`按城市筛选攻略失败: ${poiErr.message}`);
    poiIds = ((poiRows ?? []) as Array<{ id: number }>).map((r) => r.id);
    if (poiIds.length === 0) return { items: [], total: 0 };
  }

  const selectCols = "*, users (id, nickname, avatar_url), pois (id, name, image, city)";
  let dataQuery = client
    .from("guides")
    .select(selectCols)
    .eq("is_public", true)
    .eq("status", "active")
    .order(orderColumn, { ascending: false })
    .order("created_at", { ascending: false })
    .range(from, to);
  let countQuery = client
    .from("guides")
    .select("id", { count: "exact", head: true })
    .eq("is_public", true)
    .eq("status", "active");

  if (filters.source) {
    dataQuery = dataQuery.eq("source", filters.source);
    countQuery = countQuery.eq("source", filters.source);
  }
  if (filters.days === "4+") {
    dataQuery = dataQuery.gte("days", 4);
    countQuery = countQuery.gte("days", 4);
  } else if (filters.days) {
    dataQuery = dataQuery.eq("days", filters.days);
    countQuery = countQuery.eq("days", filters.days);
  }
  if (poiIds) {
    dataQuery = dataQuery.in("poi_id", poiIds);
    countQuery = countQuery.in("poi_id", poiIds);
  }

  const [{ data, error }, { count, error: countErr }] = await Promise.all([dataQuery, countQuery]);
  if (error) throw new Error(`查询推荐攻略失败: ${error.message}`);
  if (countErr) throw new Error(`统计攻略失败: ${countErr.message}`);
  const items = ((data ?? []) as GuideJoined[]).map(toSummary);

  if (opts.viewerId != null && items.length > 0) {
    const { getMyLikedGuideIds } = await import("@/server/guide-social-repo");
    const liked = await getMyLikedGuideIds(opts.viewerId, items.map((g) => g.id));
    for (const g of items) g.liked = liked.has(g.id);
  }
  return { items, total: count ?? 0 };
}

/** 攻略广场筛选用的城市选项（按攻略数量降序，最多 24 个） */
export async function listRecommendedGuideCities(): Promise<string[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("guides")
    .select("pois (city)")
    .eq("is_public", true)
    .eq("status", "active")
    .limit(1000);
  if (error) throw new Error(`查询攻略城市失败: ${error.message}`);
  const rows = (data ?? []) as unknown as Array<{ pois: { city: string | null } | null }>;
  const counts = new Map<string, number>();
  for (const r of rows) {
    const c = r.pois?.city?.trim();
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
    .slice(0, 24)
    .map(([c]) => c);
}

/** 我的攻略（评分降序优先） */
export async function listMyGuides(userId: number): Promise<GuideSummary[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("guides")
    .select("*, users (id, nickname, avatar_url), pois (id, name, image, city)")
    .eq("user_id", userId)
    .order("score", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(`查询我的攻略失败: ${error.message}`);
  return ((data ?? []) as GuideJoined[]).map(toSummary);
}

export async function getGuide(id: number, viewerId?: number | null): Promise<GuideDetail | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("guides")
    .select("*, users (id, nickname, avatar_url), pois (id, name, image, city)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`查询攻略失败: ${error.message}`);
  if (!data) return null;
  const row = data as GuideJoined;
  // 管理员下架的攻略：仅作者可见
  if (row.status === "removed" && row.user_id !== viewerId) return null;
  // 私密攻略仅作者可见
  if (!row.is_public && row.user_id !== viewerId) return null;
  const detail: GuideDetail = { ...toSummary(row), content: row.content };
  if (viewerId != null) {
    const { getMyLikedGuideIds } = await import("@/server/guide-social-repo");
    detail.liked = (await getMyLikedGuideIds(viewerId, [id])).has(id);
  }
  return detail;
}

export interface UpdateGuideInput {
  title?: string;
  content?: string;
  travelDate?: string | null;
  days?: number;
  budget?: number | null;
  isPublic?: boolean;
}

/** 编辑自己的攻略（仅作者；返回更新后的详情，非作者返回 null） */
export async function updateGuide(id: number, userId: number, input: UpdateGuideInput): Promise<GuideDetail | null> {
  const client = getSupabaseClient();
  const patch: Record<string, unknown> = {};
  if (input.title != null) patch.title = input.title.slice(0, 128);
  if (input.content != null) patch.content = input.content;
  if (input.travelDate !== undefined) patch.travel_date = input.travelDate;
  if (input.days != null) patch.days = input.days;
  if (input.budget !== undefined) patch.budget = input.budget;
  if (input.isPublic != null) patch.is_public = input.isPublic;
  if (Object.keys(patch).length === 0) return getGuide(id, userId);
  const { data, error } = await client
    .from("guides")
    .update(patch)
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");
  if (error) throw new Error(`更新攻略失败: ${error.message}`);
  if ((data?.length ?? 0) === 0) return null;
  return getGuide(id, userId);
}

/** 删除自己的攻略（返回是否删除成功） */
export async function deleteMyGuide(id: number, userId: number): Promise<boolean> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("guides")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");
  if (error) throw new Error(`删除攻略失败: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/* ------------------------------- 攻略历史版本 ------------------------------- */

export interface GuideVersionItem {
  id: number;
  guide_id: number;
  title: string;
  content: string;
  note: string;
  created_at: string;
}

/** 快照攻略当前版本（AI 修改 / 手动编辑 / 回退前调用；攻略不存在时静默跳过） */
export async function snapshotGuideVersion(guideId: number, note: string): Promise<void> {
  const client = getSupabaseClient();
  const { data: guide, error: gErr } = await client
    .from("guides")
    .select("title, content")
    .eq("id", guideId)
    .maybeSingle();
  if (gErr) throw new Error(`读取攻略失败: ${gErr.message}`);
  if (!guide) return;
  const row = guide as { title: string; content: string };
  const { error } = await client.from("guide_versions").insert({
    guide_id: guideId,
    title: row.title,
    content: row.content,
    note: note.slice(0, 200),
  });
  if (error) throw new Error(`保存历史版本失败: ${error.message}`);
}

/** 历史版本列表（最新在前，最多 20 条；作者校验在路由层） */
export async function listGuideVersions(guideId: number): Promise<GuideVersionItem[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("guide_versions")
    .select("id, guide_id, title, content, note, created_at")
    .eq("guide_id", guideId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(20);
  if (error) throw new Error(`查询历史版本失败: ${error.message}`);
  return (data ?? []) as GuideVersionItem[];
}

/** 回退到指定版本：先快照当前内容（note=回退前自动备份）再覆盖；版本不存在或非作者返回 null */
export async function restoreGuideVersion(
  guideId: number,
  userId: number,
  versionId: number,
): Promise<GuideDetail | null> {
  const client = getSupabaseClient();
  const { data: version, error: vErr } = await client
    .from("guide_versions")
    .select("id, title, content")
    .eq("id", versionId)
    .eq("guide_id", guideId)
    .maybeSingle();
  if (vErr) throw new Error(`查询历史版本失败: ${vErr.message}`);
  if (!version) return null;
  const v = version as { title: string; content: string };
  await snapshotGuideVersion(guideId, "回退前自动备份");
  const { data, error } = await client
    .from("guides")
    .update({ title: v.title, content: v.content })
    .eq("id", guideId)
    .eq("user_id", userId)
    .select("id");
  if (error) throw new Error(`回退失败: ${error.message}`);
  if ((data?.length ?? 0) === 0) return null;
  return getGuide(guideId, userId);
}
