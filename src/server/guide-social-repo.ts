/**
 * 攻略社交数据层：点赞 / 评论
 * - guide_likes 唯一约束 (guide_id,user_id) 防重复；插入/删除成功才联动 guides.like_count
 * - guide_comments 支持一层回复（parent_id 指向顶层评论）；联动 guides.comment_count
 * - 评论/回复触发站内通知（攻略作者 / 被回复者），best-effort 不阻断
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import type { SessionUser } from "@/server/auth";
import { createNotification } from "@/server/notifications-repo";

export interface GuideCommentItem {
  id: number;
  guide_id: number;
  parent_id: number | null;
  content: string;
  created_at: string;
  user: { id: number; nickname: string; avatar_url: string | null } | null;
  /** 被回复人昵称（回复时展示「回复 @xxx」） */
  reply_to_nickname?: string | null;
}

/** 点赞（幂等：已点赞返回当前状态 liked=true） */
export async function likeGuide(userId: number, guideId: number): Promise<{ liked: boolean; like_count: number }> {
  const client = getSupabaseClient();
  const { error } = await client.from("guide_likes").insert({ guide_id: guideId, user_id: userId });
  if (error && !(error.message.includes("duplicate") || error.code === "23505")) {
    throw new Error(`点赞失败: ${error.message}`);
  }
  const inserted = !error;
  if (inserted) {
    // 行级唯一约束保底防重；计数读改写允许极小误差
    const { data } = await client.from("guides").select("like_count").eq("id", guideId).single();
    await client
      .from("guides")
      .update({ like_count: ((data as { like_count: number } | null)?.like_count ?? 0) + 1 })
      .eq("id", guideId);
  }
  const { data } = await client.from("guides").select("like_count").eq("id", guideId).single();
  return { liked: true, like_count: (data as { like_count: number } | null)?.like_count ?? 0 };
}

/** 取消点赞（幂等） */
export async function unlikeGuide(userId: number, guideId: number): Promise<{ liked: boolean; like_count: number }> {
  const client = getSupabaseClient();
  const { data: deleted, error } = await client
    .from("guide_likes")
    .delete()
    .eq("guide_id", guideId)
    .eq("user_id", userId)
    .select("id");
  if (error) throw new Error(`取消点赞失败: ${error.message}`);
  if ((deleted?.length ?? 0) > 0) {
    const { data } = await client.from("guides").select("like_count").eq("id", guideId).single();
    await client
      .from("guides")
      .update({ like_count: Math.max(0, ((data as { like_count: number } | null)?.like_count ?? 1) - 1) })
      .eq("id", guideId);
  }
  const { data } = await client.from("guides").select("like_count").eq("id", guideId).single();
  return { liked: false, like_count: (data as { like_count: number } | null)?.like_count ?? 0 };
}

/** 我对一批攻略的点赞状态 */
export async function getMyLikedGuideIds(userId: number, guideIds: number[]): Promise<Set<number>> {
  const set = new Set<number>();
  if (guideIds.length === 0) return set;
  const client = getSupabaseClient();
  const { data } = await client.from("guide_likes").select("guide_id").eq("user_id", userId).in("guide_id", guideIds);
  for (const r of (data ?? []) as Array<{ guide_id: number }>) set.add(r.guide_id);
  return set;
}

/** 攻略评论列表（按时间正序，含一层回复；回复紧跟顶层由前端组装） */
export async function listGuideComments(guideId: number): Promise<GuideCommentItem[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("guide_comments")
    .select("id, guide_id, parent_id, content, created_at, users (id, nickname, avatar_url)")
    .eq("guide_id", guideId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(200);
  if (error) throw new Error(`查询评论失败: ${error.message}`);

  const rows = (data ?? []) as unknown as Array<{
    id: number;
    guide_id: number;
    parent_id: number | null;
    content: string;
    created_at: string;
    users?: { id: number; nickname: string; avatar_url: string | null } | null;
  }>;
  const nicknameById = new Map<number, string>();
  for (const r of rows) if (r.users) nicknameById.set(r.id, r.users.nickname);
  return rows.map((r) => ({
    id: r.id,
    guide_id: r.guide_id,
    parent_id: r.parent_id,
    content: r.content,
    created_at: r.created_at,
    user: r.users ?? null,
    reply_to_nickname: r.parent_id != null ? nicknameById.get(r.parent_id) ?? null : null,
  }));
}

/** 发表评论 / 回复（content 1-500 字由路由校验） */
export async function addGuideComment(
  user: SessionUser,
  guideId: number,
  content: string,
  parentId?: number | null,
): Promise<GuideCommentItem> {
  const client = getSupabaseClient();

  // 校验攻略存在且公开（私密攻略仅作者可评论）
  const { data: guide, error: gErr } = await client
    .from("guides")
    .select("id, user_id, title, is_public")
    .eq("id", guideId)
    .maybeSingle();
  if (gErr || !guide) throw new Error("攻略不存在");
  const g = guide as { id: number; user_id: number | null; title: string; is_public: boolean };
  if (!g.is_public && g.user_id !== user.id) throw new Error("该攻略未公开");

  // 回复时校验父评论属于同攻略，且必须是顶层评论（禁止对回复再回复，避免无限嵌套 + 级联删除后孤儿回复）
  let replyTo: { id: number; user_id: number | null } | null = null;
  if (parentId != null) {
    const { data: parent } = await client
      .from("guide_comments")
      .select("id, user_id, parent_id")
      .eq("id", parentId)
      .eq("guide_id", guideId)
      .maybeSingle();
    if (!parent) throw new Error("被回复的评论不存在");
    const p = parent as { id: number; user_id: number | null; parent_id: number | null };
    if (p.parent_id != null) throw new Error("只能回复顶层评论");
    replyTo = p;
  }

  const { data, error } = await client
    .from("guide_comments")
    .insert({ guide_id: guideId, user_id: user.id, parent_id: parentId ?? null, content: content.slice(0, 500) })
    .select("id, guide_id, parent_id, content, created_at")
    .single();
  if (error || !data) throw new Error(`发表评论失败: ${error?.message ?? "未知"}`);
  const row = data as { id: number; guide_id: number; parent_id: number | null; content: string; created_at: string };

  // 联动评论计数
  const { data: cnt } = await client.from("guides").select("comment_count").eq("id", guideId).single();
  await client
    .from("guides")
    .update({ comment_count: ((cnt as { comment_count: number } | null)?.comment_count ?? 0) + 1 })
    .eq("id", guideId);

  // 站内通知：评论 → 攻略作者；回复 → 被回复者（均不通知自己，best-effort）
  void (async () => {
    if (replyTo && replyTo.user_id != null && replyTo.user_id !== user.id) {
      await createNotification({
        userId: replyTo.user_id,
        type: "guide_comment",
        title: `${user.nickname} 回复了你的评论`,
        body: `《${g.title}》：${content.slice(0, 60)}`,
        link: `?guide=${guideId}`,
        actorName: user.nickname,
      });
    }
    if (g.user_id != null && g.user_id !== user.id && (!replyTo || replyTo.user_id !== g.user_id)) {
      await createNotification({
        userId: g.user_id,
        type: "guide_comment",
        title: `${user.nickname} 评论了你的攻略`,
        body: `《${g.title}》：${content.slice(0, 60)}`,
        link: `?guide=${guideId}`,
        actorName: user.nickname,
      });
    }
  })();

  return {
    id: row.id,
    guide_id: row.guide_id,
    parent_id: row.parent_id,
    content: row.content,
    created_at: row.created_at,
    user: { id: user.id, nickname: user.nickname, avatar_url: user.avatar_url },
  };
}

/**
 * 删除评论（评论作者本人或攻略作者可删）
 * 删除顶层评论时其子回复一并删除；返回实际删除条数用于计数回拨
 */
export async function deleteGuideComment(
  userId: number,
  commentId: number,
): Promise<{ deleted: boolean }> {
  const client = getSupabaseClient();
  const { data: comment } = await client
    .from("guide_comments")
    .select("id, guide_id, user_id")
    .eq("id", commentId)
    .maybeSingle();
  if (!comment) return { deleted: false };
  const c = comment as { id: number; guide_id: number; user_id: number | null };

  const { data: guide } = await client.from("guides").select("user_id, comment_count").eq("id", c.guide_id).maybeSingle();
  const guideAuthorId = (guide as { user_id: number | null } | null)?.user_id ?? null;
  if (c.user_id !== userId && guideAuthorId !== userId) {
    throw new Error("无权删除该评论");
  }

  // 顶层评论级联删除子回复
  const { data: children } = await client
    .from("guide_comments")
    .delete()
    .eq("parent_id", commentId)
    .select("id");
  const { error } = await client.from("guide_comments").delete().eq("id", commentId);
  if (error) throw new Error(`删除评论失败: ${error.message}`);

  const removed = 1 + (children?.length ?? 0);
  const current = (guide as { comment_count: number } | null)?.comment_count ?? removed;
  await client
    .from("guides")
    .update({ comment_count: Math.max(0, current - removed) })
    .eq("id", c.guide_id);
  return { deleted: true };
}
