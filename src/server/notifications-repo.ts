/**
 * 站内通知数据层
 * 触发点：joinTrip（有人加入我的旅行）、leaveTrip（发起人解散旅行）、
 *         submitReview（攻略被评价）、addGuideComment（攻略被评论/回复）、
 *         sendDueTripReminders（出发前 1 天提醒）
 * 通知写入失败不阻断主流程（best-effort）。
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";

export type NotificationType =
  | "trip_join"
  | "trip_dissolved"
  | "guide_review"
  | "guide_comment"
  | "trip_reminder"
  | "admin";

export interface NotificationItem {
  id: number;
  type: NotificationType;
  title: string;
  body: string | null;
  /** 前端落地参数串，如 "?poi=12&trip=3" / "?guide=5"，无跳转目标为 null */
  link: string | null;
  actor_name: string | null;
  read_at: string | null;
  created_at: string;
}

export interface CreateNotificationInput {
  userId: number;
  type: NotificationType;
  title: string;
  body?: string | null;
  link?: string | null;
  actorName?: string | null;
}

/** 写入一条通知（静默容错：通知失败不影响业务主流程） */
export async function createNotification(input: CreateNotificationInput): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client.from("notifications").insert({
      user_id: input.userId,
      type: input.type,
      title: input.title.slice(0, 128),
      body: (input.body ?? null)?.slice(0, 256) ?? null,
      link: (input.link ?? null)?.slice(0, 128) ?? null,
      actor_name: (input.actorName ?? null)?.slice(0, 64) ?? null,
    });
    if (error) console.error("[notifications] 写入失败:", error.message);
  } catch (err) {
    console.error("[notifications] 写入异常:", err);
  }
}

/** 批量写入通知（如解散旅行通知所有参与者） */
export async function createNotifications(inputs: CreateNotificationInput[]): Promise<void> {
  if (inputs.length === 0) return;
  try {
    const client = getSupabaseClient();
    const { error } = await client.from("notifications").insert(
      inputs.map((input) => ({
        user_id: input.userId,
        type: input.type,
        title: input.title.slice(0, 128),
        body: (input.body ?? null)?.slice(0, 256) ?? null,
        link: (input.link ?? null)?.slice(0, 128) ?? null,
        actor_name: (input.actorName ?? null)?.slice(0, 64) ?? null,
      })),
    );
    if (error) console.error("[notifications] 批量写入失败:", error.message);
  } catch (err) {
    console.error("[notifications] 批量写入异常:", err);
  }
}

/** 我的通知列表（最新在前，分页） */
export async function listNotifications(
  userId: number,
  opts: { page?: number; pageSize?: number } = {},
): Promise<{ items: NotificationItem[]; total: number }> {
  const client = getSupabaseClient();
  const page = Math.max(1, Math.floor(opts.page ?? 1) || 1);
  const pageSize = Math.min(50, Math.max(1, Math.floor(opts.pageSize ?? 20) || 20));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const [{ data, error }, { count, error: countErr }] = await Promise.all([
    client
      .from("notifications")
      .select("id, type, title, body, link, actor_name, read_at, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to),
    client.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  if (error) throw new Error(`查询通知失败: ${error.message}`);
  if (countErr) throw new Error(`统计通知失败: ${countErr.message}`);
  return { items: (data ?? []) as NotificationItem[], total: count ?? 0 };
}

/** 未读通知数 */
export async function getUnreadNotificationCount(userId: number): Promise<number> {
  const client = getSupabaseClient();
  const { count, error } = await client
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw new Error(`查询未读通知失败: ${error.message}`);
  return count ?? 0;
}

/** 标记已读：传 id 标单条，不传标全部 */
export async function markNotificationsRead(userId: number, id?: number): Promise<void> {
  const client = getSupabaseClient();
  let q = client
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
  if (id != null) q = q.eq("id", id);
  const { error } = await q;
  if (error) throw new Error(`标记已读失败: ${error.message}`);
}

/** 删除单条通知（仅本人） */
export async function deleteNotification(userId: number, id: number): Promise<boolean> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("notifications")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");
  if (error) throw new Error(`删除通知失败: ${error.message}`);
  return (data?.length ?? 0) > 0;
}
