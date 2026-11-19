/**
 * 旅行群聊 数据层
 * 设计：旅行创建即建群（复用 trips 作为群聊实体，trip_participants 即群成员表）
 * - 仅参与者可读写消息（成员校验）
 * - 未读数 = last_read_at 之后且非本人发送的消息数
 * - 退出旅行（删参与者记录）= 自动退群；旅行解散（级联）= 群聊关闭
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import type { ChatMember, ChatMessageItem } from "@/lib/types";
import { parseChatCard } from "@/lib/chat-cards";

/** 群聊 AI 助手的系统账号 openid（非参与者、不占席位，仅作为消息发送者） */
export const AI_ASSISTANT_OPENID = "system:ai-assistant";

/** 是否该旅行参与者（群成员） */
export async function isChatMember(tripId: number, userId: number): Promise<boolean> {
  const client = getSupabaseClient();
  const { count, error } = await client
    .from("trip_participants")
    .select("id", { count: "exact", head: true })
    .eq("trip_id", tripId)
    .eq("user_id", userId);
  if (error) return false;
  return (count ?? 0) > 0;
}

interface MessageRow {
  id: number;
  trip_id: number;
  user_id: number;
  content: string;
  created_at: string;
}

/** 消息行 → 前端结构（附带发送者快照；AI 助手消息带 is_ai 标记） */
async function toMessageItems(rows: MessageRow[]): Promise<ChatMessageItem[]> {
  if (rows.length === 0) return [];
  const client = getSupabaseClient();
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const { data: users } = await client.from("users").select("id, nickname, avatar_url, openid").in("id", userIds);
  const userMap = new Map<number, { id: number; nickname: string; avatar_url: string | null; openid: string }>();
  for (const u of (users ?? []) as Array<{ id: number; nickname: string; avatar_url: string | null; openid: string }>) {
    userMap.set(u.id, u);
  }
  return rows.map((r) => {
    const sender = userMap.get(r.user_id);
    return {
      id: r.id,
      trip_id: r.trip_id,
      content: r.content,
      created_at: r.created_at,
      user: sender ?? { id: r.user_id, nickname: "旅友", avatar_url: null },
      is_ai: sender?.openid === AI_ASSISTANT_OPENID,
    };
  });
}

/**
 * 拉取消息（时间线分页）
 * - beforeId：加载更早（向上翻页），按 id 倒序取 limit 条后转正序返回
 * - afterId：增量拉新（轮询），按 id 正序
 */
export async function listChatMessages(
  tripId: number,
  opts: { beforeId?: number; afterId?: number; limit?: number } = {},
): Promise<ChatMessageItem[]> {
  const client = getSupabaseClient();
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  let query = client
    .from("chat_messages")
    .select("id, trip_id, user_id, content, created_at")
    .eq("trip_id", tripId)
    .order("id", { ascending: opts.afterId != null })
    .limit(limit);
  if (opts.beforeId != null) query = query.lt("id", opts.beforeId);
  if (opts.afterId != null) query = query.gt("id", opts.afterId);
  const { data, error } = await query;
  if (error) throw new Error(`查询群聊消息失败: ${error.message}`);
  const rows = (data ?? []) as MessageRow[];
  // beforeId 分支是倒序取出的，转回时间正序
  if (opts.afterId == null) rows.reverse();
  return toMessageItems(rows);
}

/** 发送消息（自动刷新本人已读时间） */
export async function postChatMessage(tripId: number, userId: number, content: string): Promise<ChatMessageItem> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("chat_messages")
    .insert({ trip_id: tripId, user_id: userId, content })
    .select("id, trip_id, user_id, content, created_at")
    .single();
  if (error || !data) throw new Error(`发送消息失败: ${error?.message ?? "未知"}`);
  await markChatRead(tripId, userId);
  const items = await toMessageItems([data as MessageRow]);
  return items[0];
}

/**
 * 删除消息：
 * - 消息发送者本人可删自己的消息
 * - 旅行发起人（群管理员）可删群内任意消息
 * 返回 'ok' | 'not_found' | 'forbidden'
 */
export async function deleteChatMessage(
  tripId: number,
  messageId: number,
  userId: number,
): Promise<"ok" | "not_found" | "forbidden"> {
  const client = getSupabaseClient();
  const { data: msg } = await client
    .from("chat_messages")
    .select("id, user_id")
    .eq("id", messageId)
    .eq("trip_id", tripId)
    .maybeSingle();
  if (!msg) return "not_found";
  const senderId = (msg as { user_id: number }).user_id;
  if (senderId !== userId) {
    const { data: trip } = await client.from("trips").select("creator_id").eq("id", tripId).maybeSingle();
    const creatorId = (trip as { creator_id: number | null } | null)?.creator_id ?? null;
    if (creatorId !== userId) return "forbidden";
  }
  const { error } = await client.from("chat_messages").delete().eq("id", messageId).eq("trip_id", tripId);
  if (error) throw new Error(`删除消息失败: ${error.message}`);
  return "ok";
}

/** 标记已读（进入群聊/收到新消息时调用） */
export async function markChatRead(tripId: number, userId: number): Promise<void> {
  const client = getSupabaseClient();
  await client
    .from("trip_participants")
    .update({ last_read_at: new Date().toISOString() })
    .eq("trip_id", tripId)
    .eq("user_id", userId);
}

/** 群成员列表（按加入时间） */
export async function listChatMembers(tripId: number): Promise<ChatMember[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trip_participants")
    .select("id, user_id, name, avatar_url, created_at")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`查询群成员失败: ${error.message}`);
  return (data ?? []).map((r) => ({
    id: r.id as number,
    user_id: r.user_id as number | null,
    name: r.name as string,
    avatar_url: (r.avatar_url as string | null) ?? null,
    joined_at: r.created_at as string,
  }));
}

/** 单旅行未读数 */
export async function getUnreadCount(tripId: number, userId: number): Promise<number> {
  const map = await getUnreadCounts(userId, [tripId], new Map([[tripId, await getLastReadAt(tripId, userId)]]));
  return map.get(tripId) ?? 0;
}

async function getLastReadAt(tripId: number, userId: number): Promise<string | null> {
  const client = getSupabaseClient();
  const { data } = await client
    .from("trip_participants")
    .select("last_read_at")
    .eq("trip_id", tripId)
    .eq("user_id", userId)
    .maybeSingle();
  return ((data as { last_read_at: string | null } | null)?.last_read_at) ?? null;
}

/**
 * 批量未读数：last_read_at 之后且非本人发送的消息数
 * （消息表按 trip 批量捞出后在内存计数，旅行消息量级可控）
 */
export async function getUnreadCounts(
  userId: number,
  tripIds: number[],
  lastReadMap: Map<number, string | null>,
): Promise<Map<number, number>> {
  const result = new Map<number, number>();
  if (tripIds.length === 0) return result;
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("chat_messages")
    .select("trip_id, user_id, created_at")
    .in("trip_id", tripIds);
  if (error) throw new Error(`统计未读消息失败: ${error.message}`);
  const counters = new Map<number, number>();
  for (const m of (data ?? []) as Array<{ trip_id: number; user_id: number; created_at: string }>) {
    if (m.user_id === userId) continue;
    const lastRead = lastReadMap.get(m.trip_id);
    if (lastRead && m.created_at <= lastRead) continue;
    counters.set(m.trip_id, (counters.get(m.trip_id) ?? 0) + 1);
  }
  for (const tripId of tripIds) result.set(tripId, counters.get(tripId) ?? 0);
  return result;
}

export interface UnreadPreview {
  sender_name: string;
  content: string;
}

/**
 * 批量未读消息预览：每个旅行最新一条未读消息（发送者昵称 + 内容）。
 * 用于移动端新消息通知（桌面/锁屏/悬浮），与 getUnreadCounts 同源过滤。
 */
export async function getUnreadPreviews(
  userId: number,
  tripIds: number[],
  lastReadMap: Map<number, string | null>,
): Promise<Map<number, UnreadPreview | null>> {
  const result = new Map<number, UnreadPreview | null>();
  if (tripIds.length === 0) return result;
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("chat_messages")
    .select("trip_id, user_id, content, created_at")
    .in("trip_id", tripIds)
    .order("id", { ascending: true });
  if (error) throw new Error(`查询未读消息预览失败: ${error.message}`);

  // 每个旅行取最新一条未读消息（id 升序 → 同 trip 后写覆盖 = 最新）
  const latest = new Map<number, { user_id: number; content: string }>();
  for (const m of (data ?? []) as Array<{ trip_id: number; user_id: number; content: string; created_at: string }>) {
    if (m.user_id === userId) continue;
    const lastRead = lastReadMap.get(m.trip_id);
    if (lastRead && m.created_at <= lastRead) continue;
    const card = parseChatCard(m.content);
    latest.set(m.trip_id, {
      user_id: m.user_id,
      content: card ? `[分享] ${card.title}` : m.content,
    });
  }

  const senderIds = [...new Set([...latest.values()].map((v) => v.user_id))];
  const nameMap = new Map<number, string>();
  if (senderIds.length > 0) {
    const { data: users } = await client.from("users").select("id, nickname, openid").in("id", senderIds);
    for (const u of (users ?? []) as Array<{ id: number; nickname: string; openid: string }>) {
      nameMap.set(u.id, u.openid === AI_ASSISTANT_OPENID ? "AI 助手" : u.nickname);
    }
  }

  for (const tripId of tripIds) {
    const l = latest.get(tripId);
    result.set(tripId, l ? { sender_name: nameMap.get(l.user_id) ?? "旅友", content: l.content } : null);
  }
  return result;
}
