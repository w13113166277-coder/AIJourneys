/**
 * 攻略评价数据层
 * 规则：旅行参与者对发起人该次旅行关联的攻略评价一次（可改评）；
 * 评价时机：行程结束后（出发日期已过）才可评价；
 * 好评 +10 / 中评 0 / 差评 -10；等额联动：攻略得分变动多少，发起人 users.points 等额变动（负分触发禁发起）。
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import type { SessionUser } from "@/server/auth";
import { REVIEW_SCORES } from "@/lib/level";
import type { ReviewRatingValue } from "@/lib/types";
import { adjustUserPoints } from "@/server/users-repo";
import { createNotification } from "@/server/notifications-repo";
import { chinaTodayStr } from "@/lib/date";
import type { MyReviewItem } from "@/lib/types";

export class ReviewError extends Error {
  constructor(
    message: string,
    public code:
      | "TRIP_NOT_FOUND"
      | "GUIDE_NOT_LINKED"
      | "NOT_PARTICIPANT"
      | "SELF_REVIEW"
      | "ALREADY_REVIEWED"
      | "TRIP_NOT_FINISHED",
  ) {
    super(message);
    this.name = "ReviewError";
  }
}

export interface ReviewResult {
  trip_id: number;
  guide_id: number;
  rating: ReviewRatingValue;
  /** 评价后攻略最新评分 */
  guide_score: number;
  /** 评价后发起人最新积分与禁发起状态 */
  creator_points: number;
  creator_level: number;
  creator_banned_until: string | null;
}

/** 提交/修改攻略评价（同一成员对同一旅行仅一条，可改评） */
export async function submitReview(
  user: SessionUser,
  tripId: number,
  rating: ReviewRatingValue,
): Promise<ReviewResult> {
  const client = getSupabaseClient();

  const { data: trip, error: tripErr } = await client
    .from("trips")
    .select("id, guide_id, creator_id, depart_date")
    .eq("id", tripId)
    .maybeSingle();
  if (tripErr) throw new Error(`查询旅行失败: ${tripErr.message}`);
  if (!trip) throw new ReviewError("旅行计划不存在", "TRIP_NOT_FOUND");

  const tripRow = trip as { id: number; guide_id: number | null; creator_id: number | null; depart_date: string };
  if (tripRow.guide_id == null) throw new ReviewError("该旅行未关联攻略，无法评价", "GUIDE_NOT_LINKED");
  if (tripRow.creator_id === user.id) throw new ReviewError("不能评价自己发起的旅行攻略", "SELF_REVIEW");

  // 行程结束后（出发日期已过）才可评价，与 me/trips trip_status 口径一致
  const today = chinaTodayStr();
  if (tripRow.depart_date >= today) {
    throw new ReviewError("行程结束后才能评价攻略", "TRIP_NOT_FINISHED");
  }

  // 仅实际参加该旅行的成员可评价
  const { count } = await client
    .from("trip_participants")
    .select("id", { count: "exact", head: true })
    .eq("trip_id", tripId)
    .eq("user_id", user.id);
  if ((count ?? 0) === 0) throw new ReviewError("只有参加该旅行的成员才能评价攻略", "NOT_PARTICIPANT");

  const guideId = tripRow.guide_id;

  // 攻略当前分与作者（发起人）
  const { data: g, error: gErr } = await client
    .from("guides")
    .select("score, user_id")
    .eq("id", guideId)
    .single();
  if (gErr || !g) throw new Error(`查询攻略失败: ${gErr?.message ?? "not found"}`);
  const guideRow = g as { score: number; user_id: number | null };
  // 积分归「发起人」（旅行组织者）；攻略 score 归攻略本身（下方单独更新 guides 表）。
  // 不能用 guideRow.user_id：发起人可挂接他人公开攻略，那样积分会错加给攻略作者。
  const creatorId = tripRow.creator_id;

  // 已有评价 → 改评（按差值 delta 同步）
  const { data: existing } = await client
    .from("guide_reviews")
    .select("id, rating")
    .eq("guide_id", guideId)
    .eq("trip_id", tripId)
    .eq("reviewer_id", user.id)
    .maybeSingle();
  const oldRating = (existing as { id: number; rating: ReviewRatingValue } | null)?.rating ?? null;
  const delta = REVIEW_SCORES[rating] - (oldRating != null ? REVIEW_SCORES[oldRating] : 0);

  if (existing) {
    const { error } = await client
      .from("guide_reviews")
      .update({ rating, updated_at: new Date().toISOString() })
      .eq("id", (existing as { id: number }).id);
    if (error) throw new Error(`更新评价失败: ${error.message}`);
  } else {
    const { error } = await client.from("guide_reviews").insert({
      guide_id: guideId,
      trip_id: tripId,
      reviewer_id: user.id,
      rating,
    });
    if (error) {
      // 唯一约束冲突 = 并发重复评价
      if (error.message.includes("duplicate") || error.code === "23505") {
        throw new ReviewError("你已评价过该攻略，可修改评价", "ALREADY_REVIEWED");
      }
      throw new Error(`提交评价失败: ${error.message}`);
    }
  }

  let guideScore = guideRow.score;

  // 同步攻略评分与发起人积分（delta=0 时跳过写入）
  let creatorPoints = 0;
  let creatorBannedUntil: string | null = null;

  if (delta !== 0) {
    // 数据库函数原子自增评分，避免与并发评价互相覆盖
    const { data: nextScore, error: upErr } = await client.rpc("fn_adjust_guide_score", {
      p_guide_id: guideId,
      p_delta: delta,
    });
    if (upErr) throw new Error(`更新攻略评分失败: ${upErr.message}`);
    guideScore = typeof nextScore === "number" ? nextScore : guideRow.score + delta;
    if (creatorId != null) {
      const change = await adjustUserPoints(creatorId, delta);
      creatorPoints = change.points;
      creatorBannedUntil = change.bannedUntil;
    }
  } else if (creatorId != null) {
    const { data: u } = await client.from("users").select("points, create_trip_banned_until").eq("id", creatorId).maybeSingle();
    creatorPoints = (u as { points: number; create_trip_banned_until: string | null } | null)?.points ?? 0;
    creatorBannedUntil = (u as { points: number; create_trip_banned_until: string | null } | null)?.create_trip_banned_until ?? null;
  }

  // 站内通知：攻略被评价 → 通知攻略作者（best-effort，不阻断评价流程）
  if (creatorId != null && creatorId !== user.id) {
    const RATING_TEXT: Record<ReviewRatingValue, string> = { good: "好评", neutral: "中评", bad: "差评" };
    void (async () => {
      const { data: g2 } = await client.from("guides").select("title").eq("id", guideId).maybeSingle();
      const guideTitle = (g2 as { title: string } | null)?.title ?? "攻略";
      await createNotification({
        userId: creatorId,
        type: "guide_review",
        title: `${user.nickname} 给了你的攻略一个${RATING_TEXT[rating]}`,
        body: `《${guideTitle}》当前评分 ${guideScore}`,
        link: `?guide=${guideId}`,
        actorName: user.nickname,
      });
    })();
  }

  return {
    trip_id: tripId,
    guide_id: guideId,
    rating,
    guide_score: guideScore,
    creator_points: creatorPoints,
    creator_level: Math.max(0, Math.floor(creatorPoints / 100)),
    creator_banned_until: creatorBannedUntil,
  };
}

/** 我的评价列表（最新在前，≤50 条） */
export async function listMyReviews(userId: number): Promise<MyReviewItem[]> {
  const client = getSupabaseClient();

  const { data, error } = await client
    .from("guide_reviews")
    .select("id, guide_id, rating, created_at, guides (title, score, poi_id)")
    .eq("reviewer_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`查询评价失败: ${error.message}`);
  if (!data || data.length === 0) return [];

  type GuideEmb = { title: string; score: number; poi_id: number | null } | null;
  type Row = { id: number; guide_id: number; rating: ReviewRatingValue; created_at: string; guides: GuideEmb | GuideEmb[] | null };
  const rows = data as unknown as Row[];
  const guideOf = (r: Row): GuideEmb => {
    if (!r.guides) return null;
    return Array.isArray(r.guides) ? (r.guides[0] ?? null) : r.guides;
  };

  // 批量取 poi 名称
  const poiIds = Array.from(new Set(rows.map((r) => guideOf(r)?.poi_id).filter((x): x is number => x != null)));
  const poiNameMap = new Map<number, string>();
  if (poiIds.length > 0) {
    const { data: pois } = await client.from("pois").select("id, name").in("id", poiIds);
    for (const p of (pois ?? []) as { id: number; name: string }[]) poiNameMap.set(p.id, p.name);
  }

  return rows.map((r) => {
    const g = guideOf(r);
    return {
      id: r.id,
      guide_id: r.guide_id,
      guide_title: g?.title ?? "攻略",
      poi_name: g?.poi_id != null ? (poiNameMap.get(g.poi_id) ?? null) : null,
      rating: r.rating,
      guide_score: g?.score ?? 0,
      created_at: r.created_at,
    };
  });
}
