/**
 * 旅行计划 / 参与者 / 留言 数据层
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import type { SessionUser } from "@/server/auth";
import type { MyTripItem, OpenTripItem, ReviewRatingValue, TripCommentItem, TripSummary } from "@/lib/types";
import { refreshBanIfExpired } from "@/server/users-repo";
import { getUnreadCounts, getUnreadPreviews } from "@/server/chat-repo";
import { realnameRequired } from "@/server/feature-flags";
import { createNotification, createNotifications } from "@/server/notifications-repo";
import { chinaDateAfter, chinaTodayStr } from "@/lib/date";

export interface TripRow {
  id: number;
  poi_id: number;
  guide_id: number | null;
  creator_id: number | null;
  creator_name: string;
  creator_contact: string;
  title: string | null;
  depart_date: string;
  max_people: number;
  note: string | null;
  status: string;
  gather_place_name: string | null;
  gather_lat: string | number | null;
  gather_lng: string | number | null;
  gather_at: string | null;
  budget: number | null;
  actual_cost: number | null;
  reminder_sent: boolean | null;
  created_at: string;
}

interface ParticipantRow {
  id: number;
  trip_id: number;
  user_id: number | null;
  name: string;
  contact: string;
  avatar_url: string | null;
}

function todayStr(): string {
  return chinaTodayStr();
}

async function getParticipants(tripIds: number[]): Promise<Map<number, ParticipantRow[]>> {
  const map = new Map<number, ParticipantRow[]>();
  if (tripIds.length === 0) return map;
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trip_participants")
    .select("*")
    .in("trip_id", tripIds)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`查询参与者失败: ${error.message}`);
  for (const r of (data ?? []) as ParticipantRow[]) {
    const list = map.get(r.trip_id) ?? [];
    list.push(r);
    map.set(r.trip_id, list);
  }
  return map;
}

interface TripExtras {
  creatorPoints: Map<number, number>;
  creatorRealname: Map<number, boolean>;
  guideScores: Map<number, number>;
}

/** 批量取旅行附加信息：发起人积分（换算等级）、实名状态与关联攻略评分 */
async function getTripExtras(rows: TripRow[]): Promise<TripExtras> {
  const creatorIds = [...new Set(rows.map((r) => r.creator_id).filter((v): v is number => v != null))];
  const guideIds = [...new Set(rows.map((r) => r.guide_id).filter((v): v is number => v != null))];
  const client = getSupabaseClient();
  const creatorPoints = new Map<number, number>();
  const creatorRealname = new Map<number, boolean>();
  const guideScores = new Map<number, number>();
  if (creatorIds.length > 0) {
    const { data } = await client.from("users").select("id, points, real_name_verified").in("id", creatorIds);
    for (const u of (data ?? []) as Array<{ id: number; points: number; real_name_verified: boolean }>) {
      creatorPoints.set(u.id, u.points);
      creatorRealname.set(u.id, !!u.real_name_verified);
    }
  }
  if (guideIds.length > 0) {
    const { data } = await client.from("guides").select("id, score").in("id", guideIds);
    for (const g of (data ?? []) as Array<{ id: number; score: number }>) guideScores.set(g.id, g.score);
  }
  return { creatorPoints, creatorRealname, guideScores };
}

/** 批量取「我对这些旅行关联攻略的评价」（reviewer 视角，key=tripId） */
async function getMyReviews(userId: number, tripIds: number[]): Promise<Map<number, ReviewRatingValue>> {
  const map = new Map<number, ReviewRatingValue>();
  if (tripIds.length === 0) return map;
  const client = getSupabaseClient();
  const { data } = await client
    .from("guide_reviews")
    .select("trip_id, rating")
    .eq("reviewer_id", userId)
    .in("trip_id", tripIds);
  for (const r of (data ?? []) as Array<{ trip_id: number; rating: ReviewRatingValue }>) {
    map.set(r.trip_id, r.rating);
  }
  return map;
}

function toSummary(
  row: TripRow,
  participants: ParticipantRow[],
  currentUserId?: number,
  extras?: TripExtras,
): TripSummary {
  const creatorPoints = row.creator_id != null ? extras?.creatorPoints.get(row.creator_id) : undefined;
  return {
    id: row.id,
    poi_id: row.poi_id,
    guide_id: row.guide_id,
    title: row.title,
    depart_date: row.depart_date,
    max_people: row.max_people,
    status: row.status === "closed" ? "closed" : "open",
    note: row.note,
    creator_name: row.creator_name,
    creator_level: creatorPoints != null ? Math.max(0, Math.floor(creatorPoints / 100)) : undefined,
    creator_realname_verified: row.creator_id != null ? (extras?.creatorRealname.get(row.creator_id) ?? false) : undefined,
    guide_score: row.guide_id != null ? (extras?.guideScores.get(row.guide_id) ?? 0) : null,
    gather_place_name: row.gather_place_name ?? null,
    gather_lat: row.gather_lat != null ? Number(row.gather_lat) : null,
    gather_lng: row.gather_lng != null ? Number(row.gather_lng) : null,
    gather_at: row.gather_at ?? null,
    budget: row.budget ?? null,
    participant_count: participants.length,
    participants: participants.map((p) => ({ id: p.id, name: p.name, avatar_url: p.avatar_url })),
    joined: currentUserId != null ? participants.some((p) => p.user_id === currentUserId) : undefined,
    is_creator: currentUserId != null ? row.creator_id === currentUserId : undefined,
  };
}

/** 某游玩点下的旅行计划（已出发 / 满员的行程不再展示；本人参与的保留入口） */
export async function listTripsForPoi(poiId: number, currentUserId?: number): Promise<TripSummary[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trips")
    .select("*")
    .eq("poi_id", poiId)
    .order("depart_date", { ascending: true });
  if (error) throw new Error(`查询旅行计划失败: ${error.message}`);
  const rows = (data ?? []) as TripRow[];
  const [byTrip, extras] = await Promise.all([getParticipants(rows.map((r) => r.id)), getTripExtras(rows)]);
  const today = todayStr();
  return rows
    .map((r) => toSummary(r, byTrip.get(r.id) ?? [], currentUserId, extras))
    .filter((t) => {
      // 已过期（已出发）的一律不展示；本人发起的/已参加的行程在「我的行程」里查看
      if (t.depart_date < today) return false;
      // 满员的行程不再展示，但本人发起或已参加的仍保留入口（可进群聊/工具箱）
      const mine = t.is_creator || t.joined;
      if (t.participant_count >= t.max_people && !mine) return false;
      return true;
    })
    .sort((a, b) => a.depart_date.localeCompare(b.depart_date));
}

/**
 * 约伴广场：跨游玩点的「可加入」旅行（open + 未过期 + 未满员），默认按出发日期升序。
 * 支持城市 / 出发时段 / 预算上限 / 最少剩余名额筛选与排序（筛选均在服务端完成）。
 */
export interface ListOpenTripsOptions {
  city?: string | null;
  /** 出发时段：7 天或 30 天内（含边界） */
  withinDays?: 7 | 30 | null;
  /** 预算上限（元/人；未填预算的行程同样保留） */
  budgetMax?: number | null;
  /** 最少剩余名额（max_people - participant_count >= minSeats） */
  minSeats?: number | null;
  sort?: "date" | "newest";
}

export async function listOpenTrips(
  limit = 50,
  currentUserId?: number,
  opts: ListOpenTripsOptions = {},
): Promise<OpenTripItem[]> {
  const client = getSupabaseClient();
  const today = todayStr();
  const city = opts.city?.trim() || null;

  // 城市挂在 pois 上：先解析 poi_id，避免 PostgREST 嵌套过滤的歧义
  let poiIds: number[] | null = null;
  if (city) {
    const { data: poiRows, error: poiErr } = await client.from("pois").select("id").eq("city", city).limit(2000);
    if (poiErr) throw new Error(`按城市筛选约伴失败: ${poiErr.message}`);
    poiIds = ((poiRows ?? []) as Array<{ id: number }>).map((r) => r.id);
    if (poiIds.length === 0) return [];
  }

  const sort = opts.sort ?? "date";
  let query = client
    .from("trips")
    .select("*, pois (id, name, image, city)")
    .eq("status", "open")
    .gte("depart_date", today);
  if (poiIds) query = query.in("poi_id", poiIds);
  if (opts.withinDays) query = query.lte("depart_date", chinaDateAfter(opts.withinDays));
  if (opts.budgetMax != null) query = query.or(`budget.is.null,budget.lte.${opts.budgetMax}`);
  query =
    sort === "newest"
      ? query.order("created_at", { ascending: false })
      : query.order("depart_date", { ascending: true }).order("created_at", { ascending: false });
  // 满员 / 剩余名额依赖参与者聚合，SQL 无法直接过滤：多取一些再后置过滤，尽量填满 limit
  const { data, error } = await query.limit(Math.min(limit * 3, 200));
  if (error) throw new Error(`查询约伴广场失败: ${error.message}`);

  type JoinedRow = TripRow & {
    pois: { id: number; name: string; image: string | null; city: string } | null;
  };
  const rows = (data ?? []) as unknown as JoinedRow[];
  const [byTrip, extras] = await Promise.all([
    getParticipants(rows.map((r) => r.id)),
    getTripExtras(rows as TripRow[]),
  ]);

  return rows
    .map((r) => {
      const participants = byTrip.get(r.id) ?? [];
      const creatorPoints = r.creator_id != null ? extras.creatorPoints.get(r.creator_id) : undefined;
      return {
        trip_id: r.id,
        poi_id: r.poi_id,
        poi_name: r.pois?.name ?? "未知地点",
        poi_image: r.pois?.image ?? null,
        city: r.pois?.city ?? "",
        depart_date: r.depart_date,
        max_people: r.max_people,
        participant_count: participants.length,
        creator_name: r.creator_name,
        creator_level: creatorPoints != null ? Math.max(0, Math.floor(creatorPoints / 100)) : 0,
        gather_place_name: r.gather_place_name ?? null,
        gather_at: r.gather_at ?? null,
        budget: r.budget ?? null,
        joined: currentUserId != null ? participants.some((p) => p.user_id === currentUserId) : false,
        is_creator: currentUserId != null ? r.creator_id === currentUserId : false,
      };
    })
    // 满员的不再展示；有剩余名额要求时一并过滤
    .filter(
      (t) =>
        t.participant_count < t.max_people &&
        (opts.minSeats == null || t.max_people - t.participant_count >= opts.minSeats),
    )
    .slice(0, limit);
}

/** 约伴广场筛选用的城市选项（仅统计仍可加入的行程，按数量降序，最多 24 个） */
export async function listOpenTripCities(): Promise<string[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trips")
    .select("id, max_people, pois (city)")
    .eq("status", "open")
    .gte("depart_date", todayStr())
    .limit(1000);
  if (error) throw new Error(`查询约伴城市失败: ${error.message}`);

  type CityRow = { id: number; max_people: number; pois: { city: string | null } | null };
  const rows = (data ?? []) as unknown as CityRow[];
  if (rows.length === 0) return [];

  // 满员行程在广场不可见，所在城市也不应出现在筛选选项里
  const { data: partRows, error: partErr } = await client
    .from("trip_participants")
    .select("trip_id")
    .in(
      "trip_id",
      rows.map((r) => r.id),
    );
  if (partErr) throw new Error(`统计约伴城市失败: ${partErr.message}`);
  const joinedByTrip = new Map<number, number>();
  for (const p of (partRows ?? []) as Array<{ trip_id: number }>) {
    joinedByTrip.set(p.trip_id, (joinedByTrip.get(p.trip_id) ?? 0) + 1);
  }

  const counts = new Map<string, number>();
  for (const r of rows) {
    if ((joinedByTrip.get(r.id) ?? 0) >= r.max_people) continue;
    const c = r.pois?.city?.trim();
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
    .slice(0, 24)
    .map(([c]) => c);
}

export async function getTripRow(tripId: number): Promise<TripRow | null> {
  const client = getSupabaseClient();
  const { data, error } = await client.from("trips").select("*").eq("id", tripId).maybeSingle();
  if (error) throw new Error(`查询旅行失败: ${error.message}`);
  return (data as TripRow | null) ?? null;
}

/**
 * 行程是否仍可报名：报名未截止、尚未出发、且未满员。
 * 分享卡片（微信/OG）、外部跳转等场景用它判断是否还能对外「招募」。
 */
export async function isTripJoinable(trip: TripRow): Promise<boolean> {
  if (trip.status !== "open") return false;
  if (trip.depart_date < todayStr()) return false;
  const byTrip = await getParticipants([trip.id]);
  return (byTrip.get(trip.id)?.length ?? 0) < trip.max_people;
}

export interface CreateTripInput {
  departDate: string;
  maxPeople: number;
  guideId?: number | null;
  title?: string | null;
  note?: string | null;
  /** 集合点（高德选点快照，必填） */
  gatherPlaceName: string;
  gatherLat: number;
  gatherLng: number;
  /** 集合时间（ISO 字符串，必填） */
  gatherAt: string;
  /** 预算（元，选填） */
  budget?: number | null;
}

/**
 * 发起旅行：同一 (游玩点, 出发日期, 发起人) 幂等（重复发起返回已有）。
 * 发起人自动成为参与者。
 */
export async function createTrip(
  user: SessionUser,
  poiId: number,
  input: CreateTripInput,
): Promise<{ trip: TripSummary; created: boolean }> {
  const client = getSupabaseClient();

  // 实名认证校验：发起旅行须已完成实名
  // 注：本轮暂时关闭实名要求（realnameRequired()=false 时跳过；REALNAME_REQUIRED=true 恢复拦截）
  if (realnameRequired() && !user.real_name_verified) {
    throw new TripJoinError("完成实名认证后才能发起旅行", "REALNAME_REQUIRED");
  }

  // 禁发起校验（到期自动清零解除；负分触发 30 天禁令）
  const ban = await refreshBanIfExpired(user.id);
  if (ban.bannedUntil) {
    throw new TripJoinError(
      "你的积分暂为负分，发起功能已暂停，到期后自动恢复",
      "TRIP_CREATE_BANNED",
      ban.bannedUntil,
    );
  }

  // 关联攻略校验：必须存在且属于同一游玩点
  if (input.guideId != null) {
    const { data: guide } = await client
      .from("guides")
      .select("id, poi_id")
      .eq("id", input.guideId)
      .maybeSingle();
    if (!guide || (guide as { poi_id: number }).poi_id !== poiId) {
      throw new TripJoinError("关联的攻略不存在或与游玩点不匹配", "TRIP_NOT_FOUND");
    }
  }

  const { data: existing } = await client
    .from("trips")
    .select("*")
    .eq("poi_id", poiId)
    .eq("depart_date", input.departDate)
    .eq("creator_id", user.id)
    .maybeSingle();
  if (existing) {
    const existingRow = existing as TripRow;
    const [byTrip, extras] = await Promise.all([getParticipants([existingRow.id]), getTripExtras([existingRow])]);
    return {
      trip: toSummary(existingRow, byTrip.get(existingRow.id) ?? [], user.id, extras),
      created: false,
    };
  }

  const contact = user.phone ?? "";
  const { data: inserted, error } = await client
    .from("trips")
    .insert({
      poi_id: poiId,
      guide_id: input.guideId ?? null,
      creator_id: user.id,
      creator_name: user.nickname.slice(0, 64),
      creator_contact: contact.slice(0, 128),
      title: input.title?.slice(0, 128) ?? null,
      depart_date: input.departDate,
      max_people: input.maxPeople,
      note: input.note ?? null,
      status: "open",
      gather_place_name: input.gatherPlaceName.slice(0, 120),
      gather_lat: input.gatherLat,
      gather_lng: input.gatherLng,
      gather_at: input.gatherAt,
      budget: input.budget ?? null,
    })
    .select("*")
    .single();
  if (error || !inserted) throw new Error(`发起旅行失败: ${error?.message ?? "未知"}`);

  const tripId = (inserted as TripRow).id;
  await client.from("trip_participants").insert({
    trip_id: tripId,
    user_id: user.id,
    name: user.nickname.slice(0, 64),
    contact: contact.slice(0, 128),
    avatar_url: user.avatar_url,
  });

  const insertedRow = inserted as TripRow;
  const [byTrip, extras] = await Promise.all([getParticipants([tripId]), getTripExtras([insertedRow])]);
  return { trip: toSummary(insertedRow, byTrip.get(tripId) ?? [], user.id, extras), created: true };
}

export class TripJoinError extends Error {
  constructor(
    message: string,
    public code: "TRIP_FULL" | "TRIP_CLOSED" | "TRIP_NOT_FOUND" | "TRIP_CREATE_BANNED" | "REALNAME_REQUIRED",
    public bannedUntil?: string | null,
  ) {
    super(message);
    this.name = "TripJoinError";
  }
}

/** 参加旅行（幂等：已参加直接返回；满员/关闭报错） */
export async function joinTrip(
  user: SessionUser,
  tripId: number,
): Promise<{ trip: TripSummary; alreadyJoined: boolean }> {
  const client = getSupabaseClient();
  // 实名认证校验：参加旅行须已完成实名
  // 注：本轮暂时关闭实名要求（realnameRequired()=false 时跳过；REALNAME_REQUIRED=true 恢复拦截）
  if (realnameRequired() && !user.real_name_verified) {
    throw new TripJoinError("完成实名认证后才能参加旅行", "REALNAME_REQUIRED");
  }
  const row = await getTripRow(tripId);
  if (!row) throw new TripJoinError("旅行计划不存在", "TRIP_NOT_FOUND");
  if (row.status !== "open") throw new TripJoinError("该旅行已截止报名", "TRIP_CLOSED");
  // 已过出发日期的旅行不得再报名（否则可继续读取参与者专属数据）
  if (row.depart_date < todayStr()) throw new TripJoinError("该旅行已出发，报名已截止", "TRIP_CLOSED");

  const [byTrip, extras] = await Promise.all([getParticipants([tripId]), getTripExtras([row])]);
  const participants = byTrip.get(tripId) ?? [];
  if (participants.some((p) => p.user_id === user.id)) {
    return { trip: toSummary(row, participants, user.id, extras), alreadyJoined: true };
  }
  if (participants.length >= row.max_people) {
    throw new TripJoinError("这个旅行已经满员啦", "TRIP_FULL");
  }

  const { error } = await client.from("trip_participants").insert({
    trip_id: tripId,
    user_id: user.id,
    name: user.nickname.slice(0, 64),
    contact: (user.phone ?? "").slice(0, 128),
    avatar_url: user.avatar_url,
  });
  if (error) {
    // 唯一约束冲突 = 并发重复参加，按已参加处理
    if (error.message.includes("duplicate") || error.code === "23505") {
      const again = await getParticipants([tripId]);
      return { trip: toSummary(row, again.get(tripId) ?? [], user.id, extras), alreadyJoined: true };
    }
    throw new Error(`参加旅行失败: ${error.message}`);
  }
  const after = await getParticipants([tripId]);
  const afterList = after.get(tripId) ?? [];
  // 并发复核：极端并发下「满员检查→插入」之间可能被竞态绕过，插入后若超员则回滚本用户，保证不超员
  if (afterList.length > row.max_people) {
    await client.from("trip_participants").delete().eq("trip_id", tripId).eq("user_id", user.id);
    throw new TripJoinError("这个旅行已经满员啦", "TRIP_FULL");
  }
  // 站内通知：有人加入 → 通知发起人（best-effort，不阻断加入流程）
  if (row.creator_id != null && row.creator_id !== user.id) {
    void (async () => {
      const poiName = await getPoiName(row.poi_id);
      await createNotification({
        userId: row.creator_id!,
        type: "trip_join",
        title: `${user.nickname} 加入了你的旅行`,
        body: `${poiName} · ${row.depart_date} 出发`,
        link: `?poi=${row.poi_id}&trip=${row.id}`,
        actorName: user.nickname,
      });
    })();
  }
  return { trip: toSummary(row, afterList, user.id, extras), alreadyJoined: false };
}

/** 取游玩点名称（通知文案用，失败返回兜底文案） */
async function getPoiName(poiId: number): Promise<string> {
  try {
    const client = getSupabaseClient();
    const { data } = await client.from("pois").select("name").eq("id", poiId).maybeSingle();
    return (data as { name: string } | null)?.name ?? "旅行";
  } catch {
    return "旅行";
  }
}

/** 取消报名；旅行剩余 0 人时级联删除旅行（留言随 FK 级联） */
export async function leaveTrip(
  userId: number,
  tripId: number,
): Promise<{ left: boolean; tripDeleted: boolean }> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trip_participants")
    .delete()
    .eq("trip_id", tripId)
    .eq("user_id", userId)
    .select("id");
  if (error) throw new Error(`取消报名失败: ${error.message}`);
  if (!data || data.length === 0) return { left: false, tripDeleted: false };

  // 发起人退出 = 旅行解散（级联删除参与者与留言）
  const { data: tripRow } = await client
    .from("trips")
    .select("creator_id, poi_id, depart_date")
    .eq("id", tripId)
    .maybeSingle();
  if (tripRow && (tripRow as { creator_id: number | null }).creator_id === userId) {
    const tripInfo = tripRow as { creator_id: number | null; poi_id: number; depart_date: string };
    // 解散前取出其他参与者（通知接收人）
    const { data: others } = await client
      .from("trip_participants")
      .select("user_id")
      .eq("trip_id", tripId)
      .neq("user_id", userId);
    await client.from("trips").delete().eq("id", tripId);
    // 站内通知：旅行被解散 → 通知所有参与者（best-effort）
    const recipientIds = ((others ?? []) as Array<{ user_id: number | null }>)
      .map((r) => r.user_id)
      .filter((v): v is number => v != null);
    if (recipientIds.length > 0) {
      void (async () => {
        const poiName = await getPoiName(tripInfo.poi_id);
        await createNotifications(
          recipientIds.map((uid) => ({
            userId: uid,
            type: "trip_dissolved" as const,
            title: "你参加的旅行已被发起人解散",
            body: `${poiName} · ${tripInfo.depart_date} 出发`,
          })),
        );
      })();
    }
    return { left: true, tripDeleted: true };
  }

  const { count } = await client
    .from("trip_participants")
    .select("id", { count: "exact", head: true })
    .eq("trip_id", tripId);
  if ((count ?? 0) === 0) {
    await client.from("trips").delete().eq("id", tripId);
    return { left: true, tripDeleted: true };
  }
  return { left: true, tripDeleted: false };
}

/** 我的行程（我参与的旅行，含游玩点、关联攻略、我的评价与群聊未读数） */
export async function listMyTrips(
  userId: number,
  from?: string,
  to?: string,
): Promise<MyTripItem[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trip_participants")
    .select("trip_id, last_read_at, trips (*, pois (id, name, image, city), guides (id, title, score))")
    .eq("user_id", userId);
  if (error) throw new Error(`查询我的行程失败: ${error.message}`);

  const today = todayStr();
  const items: MyTripItem[] = [];
  const tripIds: number[] = [];
  const lastReadMap = new Map<number, string | null>();
  const rows: Array<{
    trip: TripRow;
    poi: { id: number; name: string; image: string | null; city: string } | null;
    guide: { id: number; title: string; score: number } | null;
  }> = [];
  for (const r of data ?? []) {
    const t = (r as unknown as {
      last_read_at?: string | null;
      trips?: (TripRow & {
        pois?: { id: number; name: string; image: string | null; city: string } | null;
        guides?: { id: number; title: string; score: number } | null;
      }) | null;
    }).trips;
    if (!t) continue;
    // 按出发日期区间筛选（行程日历按月拉取用）
    if (from && t.depart_date < from) continue;
    if (to && t.depart_date > to) continue;
    lastReadMap.set(t.id, (r as unknown as { last_read_at?: string | null }).last_read_at ?? null);
    const { pois: poi, guides: guide, ...trip } = t;
    rows.push({ trip, poi: poi ?? null, guide: guide ?? null });
    tripIds.push(trip.id);
  }
  const [byTrip, myReviews, unreadMap, previewMap] = await Promise.all([
    getParticipants(tripIds),
    getMyReviews(userId, tripIds),
    getUnreadCounts(userId, tripIds, lastReadMap),
    getUnreadPreviews(userId, tripIds, lastReadMap),
  ]);
  for (const { trip, poi, guide } of rows) {
    items.push({
      trip_id: trip.id,
      poi_id: trip.poi_id,
      poi_name: poi?.name ?? "未知地点",
      poi_image: poi?.image ?? null,
      city: poi?.city ?? "",
      depart_date: trip.depart_date,
      max_people: trip.max_people,
      status: trip.status,
      participant_count: (byTrip.get(trip.id) ?? []).length,
      is_creator: trip.creator_id === userId,
      creator_name: trip.creator_name,
      guide_id: trip.guide_id,
      guide_title: guide?.title ?? null,
      guide_score: guide?.score ?? null,
      my_rating: myReviews.get(trip.id) ?? null,
      trip_status: trip.depart_date >= today ? "upcoming" : "past",
      gather_place_name: trip.gather_place_name ?? null,
      gather_at: trip.gather_at ?? null,
      budget: trip.budget ?? null,
      actual_cost: trip.actual_cost ?? null,
      unread_count: unreadMap.get(trip.id) ?? 0,
      last_message: previewMap.get(trip.id) ?? null,
    });
  }
  items.sort((a, b) => {
    if (a.trip_status !== b.trip_status) return a.trip_status === "upcoming" ? -1 : 1;
    return a.trip_status === "upcoming"
      ? a.depart_date.localeCompare(b.depart_date)
      : b.depart_date.localeCompare(a.depart_date);
  });
  return items;
}

/* ------------------------------- 留言 ------------------------------- */

export async function isParticipant(tripId: number, userId: number): Promise<boolean> {
  const client = getSupabaseClient();
  const { count, error } = await client
    .from("trip_participants")
    .select("id", { count: "exact", head: true })
    .eq("trip_id", tripId)
    .eq("user_id", userId);
  if (error) return false;
  return (count ?? 0) > 0;
}

/** 设置/清空成员出发点（公平会合点助手；point=null 清空）。非参与者返回 false */
export async function setDeparturePoint(
  tripId: number,
  userId: number,
  point: { name: string; lat: number; lng: number } | null,
): Promise<boolean> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trip_participants")
    .update({
      depart_place_name: point?.name ?? null,
      depart_lat: point?.lat ?? null,
      depart_lng: point?.lng ?? null,
    })
    .eq("trip_id", tripId)
    .eq("user_id", userId)
    .select("id");
  if (error) throw new Error(`设置出发点失败: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

export type LinkTripGuideResult =
  | { ok: true }
  | { ok: false; code: "TRIP_NOT_FOUND" | "NOT_CREATOR" | "GUIDE_MISMATCH" };

/** 为旅行关联攻略（仅发起人；攻略须属于同一游玩点且为本人作品） */
export async function linkTripGuide(tripId: number, userId: number, guideId: number): Promise<LinkTripGuideResult> {
  const client = getSupabaseClient();
  const trip = await getTripRow(tripId);
  if (!trip) return { ok: false, code: "TRIP_NOT_FOUND" };
  if (trip.creator_id !== userId) return { ok: false, code: "NOT_CREATOR" };
  const { data: guideRow } = await client
    .from("guides")
    .select("id, poi_id, user_id")
    .eq("id", guideId)
    .maybeSingle();
  const guide = guideRow as { id: number; poi_id: number; user_id: number } | null;
  if (!guide || guide.poi_id !== trip.poi_id || guide.user_id !== userId) {
    return { ok: false, code: "GUIDE_MISMATCH" };
  }
  const { error } = await client.from("trips").update({ guide_id: guideId }).eq("id", tripId);
  if (error) throw new Error(`关联攻略失败: ${error.message}`);
  return { ok: true };
}

export async function listComments(tripId: number): Promise<TripCommentItem[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trip_comments")
    .select("id, content, created_at, users (id, nickname, avatar_url)")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new Error(`查询留言失败: ${error.message}`);
  return (data ?? []).map((r) => {
    const u = (r as unknown as { users?: { id: number; nickname: string; avatar_url: string | null } | null }).users;
    return {
      id: r.id as number,
      content: r.content as string,
      created_at: r.created_at as string,
      user: u ?? null,
    };
  });
}

export async function addComment(tripId: number, userId: number, content: string): Promise<TripCommentItem> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trip_comments")
    .insert({ trip_id: tripId, user_id: userId, content })
    .select("id, content, created_at, users (id, nickname, avatar_url)")
    .single();
  if (error || !data) throw new Error(`发表留言失败: ${error?.message ?? "未知"}`);
  const u = (data as unknown as { users?: { id: number; nickname: string; avatar_url: string | null } | null }).users;
  return {
    id: data.id as number,
    content: data.content as string,
    created_at: data.created_at as string,
    user: u ?? null,
  };
}
