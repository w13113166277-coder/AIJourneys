import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { ensureFresh } from "@/server/pois-service";
import { chinaDateAfter, chinaDateStr, chinaTodayStr } from "@/lib/date";
import { clampPage as clampPageShared, clampPageSize as clampPageSizeShared } from "@/lib/paging";

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

const PAGE_SIZE_DEFAULT = 10;

function pageRange(page: number, pageSize: number): { from: number; to: number } {
  return { from: (page - 1) * pageSize, to: (page - 1) * pageSize + pageSize - 1 };
}

/** 页码/每页条数（统一下限/上限，非法值收敛） */
function clampPage(page: number | undefined): number {
  return clampPageShared(page);
}

function clampPageSize(size: number | undefined): number {
  return clampPageSizeShared(size, PAGE_SIZE_DEFAULT, 100);
}

function todayStr(): string {
  return chinaTodayStr();
}

// ---------------- 数据概览 ----------------

export interface AdminStats {
  poi_count: number;
  trip_count: number;
  participant_count: number;
  guide_count: number;
  user_count: number;
  favorite_count: number;
  upcoming_trip_count: number;
}

export async function getAdminStats(): Promise<AdminStats> {
  const supabase = getSupabaseClient();
  const [pois, trips, participants, guides, users, favorites, upcoming] = await Promise.all([
    supabase.from("pois").select("id", { count: "exact", head: true }),
    supabase.from("trips").select("id", { count: "exact", head: true }),
    supabase.from("trip_participants").select("id", { count: "exact", head: true }),
    supabase.from("guides").select("id", { count: "exact", head: true }),
    supabase.from("users").select("id", { count: "exact", head: true }),
    supabase.from("favorites").select("id", { count: "exact", head: true }),
    supabase.from("trips").select("id", { count: "exact", head: true }).gte("depart_date", todayStr()),
  ]);
  return {
    poi_count: pois.count ?? 0,
    trip_count: trips.count ?? 0,
    participant_count: participants.count ?? 0,
    guide_count: guides.count ?? 0,
    user_count: users.count ?? 0,
    favorite_count: favorites.count ?? 0,
    upcoming_trip_count: upcoming.count ?? 0,
  };
}

// ---------------- POI 管理 ----------------

export interface PoiAdminFilter {
  page?: number;
  pageSize?: number;
  q?: string;
  tab?: string;
  city?: string;
}

export async function listPoisAdmin(filter: PoiAdminFilter): Promise<PageResult<Record<string, unknown>>> {
  const page = clampPage(filter.page);
  const pageSize = clampPageSize(filter.pageSize);
  const { from, to } = pageRange(page, pageSize);

  const supabase = getSupabaseClient();
  let query = supabase
    .from("pois")
    .select("*", { count: "exact" })
    .order("updated_at", { ascending: false })
    .range(from, to);
  if (filter.tab) query = query.eq("category_tab", filter.tab);
  if (filter.city) query = query.ilike("city", `%${filter.city}%`);
  if (filter.q) {
    const kw = `%${filter.q}%`;
    query = query.or(`name.ilike.${kw},city.ilike.${kw},address.ilike.${kw},description.ilike.${kw}`);
  }
  const { data, count, error } = await query;
  if (error) throw new Error(`查询游玩点失败: ${error.message}`);

  const ids = (data ?? []).map((p) => p.id as number);
  const tripCount = new Map<number, number>();
  if (ids.length > 0) {
    const { data: trips } = await supabase.from("trips").select("poi_id").in("poi_id", ids);
    for (const t of trips ?? []) {
      const pid = t.poi_id as number;
      tripCount.set(pid, (tripCount.get(pid) ?? 0) + 1);
    }
  }
  const items = (data ?? []).map((p) => ({ ...p, trip_count: tripCount.get(p.id as number) ?? 0 }));
  return { items, total: count ?? 0, page, page_size: pageSize };
}

export async function deletePoiAdmin(id: number): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("pois").delete().eq("id", id);
  if (error) throw new Error(`删除游玩点失败: ${error.message}`);
}

/** 手动从推荐源拉取某城市数据入库；返回是否触发了拉取 */
export async function refreshPoisAdmin(city: string, tab: string): Promise<boolean> {
  return ensureFresh(city, tab);
}

// ---------------- 攻略管理 ----------------

export async function listGuidesAdmin(filter: {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: "active" | "removed";
  isPublic?: boolean;
  source?: "ai" | "custom";
  sort?: "latest" | "score" | "likes" | "comments";
}): Promise<PageResult<Record<string, unknown>>> {
  const page = clampPage(filter.page);
  const pageSize = clampPageSize(filter.pageSize);
  const { from, to } = pageRange(page, pageSize);

  const supabase = getSupabaseClient();
  let query = supabase
    .from("guides")
    .select(
      "id, poi_id, user_id, title, travel_date, days, budget, created_at, source, score, is_public, status, like_count, comment_count, pois(name), users(nickname)",
      { count: "exact" },
    )
    .range(from, to);
  if (filter.q) query = query.ilike("title", `%${filter.q}%`);
  if (filter.status) query = query.eq("status", filter.status);
  if (filter.isPublic !== undefined) query = query.eq("is_public", filter.isPublic);
  if (filter.source) query = query.eq("source", filter.source);
  switch (filter.sort) {
    case "score":
      query = query.order("score", { ascending: false }).order("created_at", { ascending: false });
      break;
    case "likes":
      query = query.order("like_count", { ascending: false }).order("created_at", { ascending: false });
      break;
    case "comments":
      query = query.order("comment_count", { ascending: false }).order("created_at", { ascending: false });
      break;
    default:
      query = query.order("created_at", { ascending: false });
  }
  const { data, count, error } = await query;
  if (error) throw new Error(`查询攻略失败: ${error.message}`);
  const items = (data ?? []).map((g) => {
    const row = g as unknown as {
      pois?: { name: string } | null;
      users?: { nickname: string } | null;
    } & Record<string, unknown>;
    return {
      ...g,
      poi_name: row.pois?.name ?? "-",
      author: row.users?.nickname ?? "-",
    };
  });
  return { items, total: count ?? 0, page, page_size: pageSize };
}

export async function deleteGuideAdmin(id: number): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("guides").delete().eq("id", id);
  if (error) throw new Error(`删除攻略失败: ${error.message}`);
}

/** 批量删除攻略（管理后台多选） */
export async function batchDeleteGuidesAdmin(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("guides").delete().in("id", ids);
  if (error) throw new Error(`批量删除攻略失败: ${error.message}`);
}

/** 批量下架/恢复攻略 */
export async function batchSetGuideStatusAdmin(ids: number[], status: "active" | "removed"): Promise<void> {
  if (ids.length === 0) return;
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("guides").update({ status }).in("id", ids);
  if (error) throw new Error(`批量更新攻略状态失败: ${error.message}`);
}

// ---------------- 旅行管理 ----------------

export async function listTripsAdmin(filter: {
  page?: number;
  pageSize?: number;
  scope?: "upcoming" | "past";
  status?: "open" | "closed";
}): Promise<PageResult<Record<string, unknown>>> {
  const page = clampPage(filter.page);
  const pageSize = clampPageSize(filter.pageSize);
  const { from, to } = pageRange(page, pageSize);

  const supabase = getSupabaseClient();
  let query = supabase
    .from("trips")
    .select("id, poi_id, title, creator_name, creator_contact, depart_date, max_people, status, created_at, pois(name, city)", {
      count: "exact",
    })
    .order("depart_date", { ascending: false })
    .range(from, to);
  const today = todayStr();
  if (filter.scope === "upcoming") query = query.gte("depart_date", today);
  if (filter.scope === "past") query = query.lt("depart_date", today);
  if (filter.status) query = query.eq("status", filter.status);
  const { data, count, error } = await query;
  if (error) throw new Error(`查询旅行失败: ${error.message}`);

  const ids = (data ?? []).map((t) => t.id as number);
  const pc = new Map<number, number>();
  if (ids.length > 0) {
    const { data: parts } = await supabase.from("trip_participants").select("trip_id").in("trip_id", ids);
    for (const p of parts ?? []) {
      const tid = p.trip_id as number;
      pc.set(tid, (pc.get(tid) ?? 0) + 1);
    }
  }
  const items = (data ?? []).map((t) => {
    const row = t as unknown as { pois?: { name: string; city: string } | null } & Record<string, unknown>;
    return { ...t, poi_name: row.pois?.name ?? "-", poi_city: row.pois?.city ?? "-", participant_count: pc.get(t.id as number) ?? 0 };
  });
  return { items, total: count ?? 0, page, page_size: pageSize };
}

export async function deleteTripAdmin(id: number): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("trips").delete().eq("id", id);
  if (error) throw new Error(`删除旅行失败: ${error.message}`);
}

export async function listTripParticipantsAdmin(tripId: number): Promise<Record<string, unknown>[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("trip_participants")
    .select("id, user_id, name, contact, avatar_url, created_at")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`查询参与者失败: ${error.message}`);
  return data ?? [];
}

export async function removeParticipantAdmin(id: number): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("trip_participants").delete().eq("id", id);
  if (error) throw new Error(`移除参与者失败: ${error.message}`);
}

// ---------------- 用户管理 ----------------

export async function listUsersAdmin(filter: {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: "active" | "disabled";
}): Promise<PageResult<Record<string, unknown>>> {
  const page = clampPage(filter.page);
  const pageSize = clampPageSize(filter.pageSize);
  const { from, to } = pageRange(page, pageSize);

  const supabase = getSupabaseClient();
  let query = supabase
    .from("users")
    .select("id, openid, nickname, avatar_url, phone, created_at, points, create_trip_banned_until, username, real_name_verified, real_name, status", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);
  if (filter.status) query = query.eq("status", filter.status);
  if (filter.q) {
    const kw = `%${filter.q}%`;
    query = query.or(`nickname.ilike.${kw},phone.ilike.${kw},openid.ilike.${kw},username.ilike.${kw}`);
  }
  const { data, count, error } = await query;
  if (error) throw new Error(`查询用户失败: ${error.message}`);

  const ids = (data ?? []).map((u) => u.id as number);
  const guideCount = new Map<number, number>();
  const tripCount = new Map<number, number>();
  const favCount = new Map<number, number>();
  if (ids.length > 0) {
    const [g, t, f] = await Promise.all([
      supabase.from("guides").select("user_id").in("user_id", ids),
      supabase.from("trip_participants").select("user_id").in("user_id", ids),
      supabase.from("favorites").select("user_id").in("user_id", ids),
    ]);
    for (const r of g.data ?? []) {
      const uid = r.user_id as number;
      guideCount.set(uid, (guideCount.get(uid) ?? 0) + 1);
    }
    for (const r of t.data ?? []) {
      const uid = r.user_id as number;
      tripCount.set(uid, (tripCount.get(uid) ?? 0) + 1);
    }
    for (const r of f.data ?? []) {
      const uid = r.user_id as number;
      favCount.set(uid, (favCount.get(uid) ?? 0) + 1);
    }
  }
  const maskPhone = (p: unknown): string | null => {
    const s = String(p ?? "");
    return s.length >= 7 ? `${s.slice(0, 3)}****${s.slice(-4)}` : s || null;
  };
  const items = (data ?? []).map((u) => ({
    ...u,
    phone: maskPhone((u as Record<string, unknown>).phone),
    guide_count: guideCount.get(u.id as number) ?? 0,
    trip_count: tripCount.get(u.id as number) ?? 0,
    favorite_count: favCount.get(u.id as number) ?? 0,
  }));
  return { items, total: count ?? 0, page, page_size: pageSize };
}

// ---------------- 统计增强（趋势 / 活跃 / 评论 / 通知） ----------------

export interface TrendPoint {
  date: string;
  users: number;
  trips: number;
  guides: number;
}

export interface AdminStatsExt extends AdminStats {
  comment_count: number;
  notification_count: number;
  active_user_count: number;
  disabled_user_count: number;
  trend: TrendPoint[];
}

function dateNDaysAgo(n: number): string {
  return chinaDateAfter(-n);
}

export async function getAdminStatsExt(): Promise<AdminStatsExt> {
  const supabase = getSupabaseClient();
  const base = await getAdminStats();
  const since30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const since7 = new Date(`${dateNDaysAgo(6)}T00:00:00+08:00`).toISOString();
  const [comments, notifs, activeUsers, disabledUsers, newUsers, newTrips, newGuides] = await Promise.all([
    supabase.from("guide_comments").select("id", { count: "exact", head: true }),
    supabase.from("notifications").select("id", { count: "exact", head: true }),
    supabase
      .from("auth_sessions")
      .select("user_id")
      .gte("expires_at", since30),
    supabase.from("users").select("id", { count: "exact", head: true }).eq("status", "disabled"),
    supabase.from("users").select("id,created_at").gte("created_at", since7),
    supabase.from("trips").select("id,created_at").gte("created_at", since7),
    supabase.from("guides").select("id,created_at").gte("created_at", since7),
  ]);

  const days: TrendPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const day = dateNDaysAgo(i);
    const next = dateNDaysAgo(i - 1);
    days.push({
      date: day,
      users: (newUsers.data ?? []).filter((r) => {
        const d = chinaDateStr(new Date(r.created_at as string));
        return d === day;
      }).length,
      trips: (newTrips.data ?? []).filter((r) => {
        const d = chinaDateStr(new Date(r.created_at as string));
        return d === day;
      }).length,
      guides: (newGuides.data ?? []).filter((r) => {
        const d = chinaDateStr(new Date(r.created_at as string));
        return d >= day && d < next;
      }).length,
    });
  }

  return {
    ...base,
    comment_count: comments.count ?? 0,
    notification_count: notifs.count ?? 0,
    active_user_count: new Set((activeUsers.data ?? []).map((r) => r.user_id)).size,
    disabled_user_count: disabledUsers.count ?? 0,
    trend: days,
  };
}

// ---------------- 用户禁用/启用 ----------------

export async function setUserStatusAdmin(userId: number, status: "active" | "disabled"): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("users").update({ status }).eq("id", userId);
  if (error) throw new Error(`更新用户状态失败: ${error.message}`);
  if (status === "disabled") {
    // 禁用同时吊销其全部登录会话
    await supabase.from("auth_sessions").delete().eq("user_id", userId);
  }
}

// ---------------- 攻略下架/恢复 ----------------

export async function setGuideStatusAdmin(guideId: number, status: "active" | "removed"): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("guides").update({ status }).eq("id", guideId);
  if (error) throw new Error(`更新攻略状态失败: ${error.message}`);
}

/** 管理员设置攻略公开/私密 */
export async function setGuidePublicAdmin(guideId: number, isPublic: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("guides").update({ is_public: isPublic }).eq("id", guideId);
  if (error) throw new Error(`更新攻略公开状态失败: ${error.message}`);
}

/** 后台评论列表（含攻略标题/评论人，分页） */
export async function listCommentsAdmin(filter: {
  page?: number;
  pageSize?: number;
  q?: string;
}): Promise<PageResult<Record<string, unknown>>> {
  const page = clampPage(filter.page);
  const pageSize = clampPageSize(filter.pageSize);
  const { from, to } = pageRange(page, pageSize);
  const supabase = getSupabaseClient();
  let query = supabase
    .from("guide_comments")
    .select(
      "id, guide_id, user_id, parent_id, content, created_at, users(nickname), guides(title)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(from, to);
  if (filter.q) query = query.ilike("content", `%${filter.q}%`);
  const { data, count, error } = await query;
  if (error) throw new Error(`查询评论失败: ${error.message}`);
  const items = (data ?? []).map((c) => {
    const row = c as unknown as {
      users?: { nickname: string } | null;
      guides?: { title: string } | null;
    } & Record<string, unknown>;
    return {
      ...c,
      author_name: row.users?.nickname ?? "-",
      guide_title: row.guides?.title ?? "-",
    };
  });
  return { items, total: count ?? 0, page, page_size: pageSize };
}

/** 管理员删除评论（顶层级联回复 + 攻略评论数同步） */
export async function deleteCommentAdmin(commentId: number): Promise<void> {
  const supabase = getSupabaseClient();
  const { data: row } = await supabase
    .from("guide_comments")
    .select("id, guide_id, parent_id")
    .eq("id", commentId)
    .maybeSingle<{ id: number; guide_id: number; parent_id: number | null }>();
  if (!row) return;
  let removed = 0;
  if (row.parent_id == null) {
    const { data: replies } = await supabase.from("guide_comments").select("id").eq("parent_id", row.id);
    removed = (replies?.length ?? 0) + 1;
    const { error: e1 } = await supabase.from("guide_comments").delete().eq("parent_id", row.id);
    if (e1) throw new Error(`删除回复失败: ${e1.message}`);
    const { error: e2 } = await supabase.from("guide_comments").delete().eq("id", row.id);
    if (e2) throw new Error(`删除评论失败: ${e2.message}`);
  } else {
    removed = 1;
    const { error } = await supabase.from("guide_comments").delete().eq("id", commentId);
    if (error) throw new Error(`删除评论失败: ${error.message}`);
  }
  if (removed > 0) {
    const { count } = await supabase
      .from("guide_comments")
      .select("id", { count: "exact", head: true })
      .eq("guide_id", row.guide_id);
    await supabase.from("guides").update({ comment_count: count ?? 0 }).eq("id", row.guide_id);
  }
}

// ---------------- 全局通知广播 ----------------

export async function broadcastNotificationAdmin(input: {
  title: string;
  body: string;
  link?: string | null;
}): Promise<number> {
  const supabase = getSupabaseClient();
  const { data: users, error: uErr } = await supabase.from("users").select("id").eq("status", "active");
  if (uErr) throw new Error(`读取用户失败: ${uErr.message}`);
  const rows = (users ?? []).map((u) => ({
    user_id: u.id as number,
    type: "admin",
    title: input.title,
    body: input.body,
    link: input.link ?? null,
  }));
  if (rows.length === 0) return 0;
  // 分批 upsert（每批 200 行）
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabase.from("notifications").insert(rows.slice(i, i + 200));
    if (error) throw new Error(`广播失败: ${error.message}`);
  }
  return rows.length;
}
