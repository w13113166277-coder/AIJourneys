/**
 * 旅行实用工具数据层：AA 费用分摊、物品清单、预算、出发提醒
 * ----------------------------------------------------------
 * 权限：所有读写仅限该 trip 的参与者（API 层先 assertParticipant）。
 * 金额：整数元；人均按实际分摊人数计算（不整除时余数计入第一个分摊人，前端展示人均≈）。
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { createNotification } from "@/server/notifications-repo";
import { chinaDateAfter } from "@/lib/date";

/* ----------------------------- 参与者校验 ----------------------------- */

export interface ParticipantRow {
  id: number;
  trip_id: number;
  user_id: number | null;
  name: string;
}

/** 取旅行参与者；userId 非参与者时返回 null */
export async function getParticipant(tripId: number, userId: number): Promise<ParticipantRow | null> {
  const client = getSupabaseClient();
  const { data } = await client
    .from("trip_participants")
    .select("id, trip_id, user_id, name")
    .eq("trip_id", tripId)
    .eq("user_id", userId)
    .maybeSingle();
  return (data as ParticipantRow | null) ?? null;
}

/** 旅行全部参与者（快照名 + user_id） */
export async function listParticipants(tripId: number): Promise<ParticipantRow[]> {
  const client = getSupabaseClient();
  const { data } = await client
    .from("trip_participants")
    .select("id, trip_id, user_id, name")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true });
  return (data as ParticipantRow[] | null) ?? [];
}

export interface ParticipantDepartureRow extends ParticipantRow {
  avatar_url: string | null;
  depart_place_name: string | null;
  depart_lat: string | number | null;
  depart_lng: string | number | null;
}

/** 参与者 + 出发点（公平会合点助手） */
export async function listParticipantsWithDeparture(tripId: number): Promise<ParticipantDepartureRow[]> {
  const client = getSupabaseClient();
  const { data } = await client
    .from("trip_participants")
    .select("id, trip_id, user_id, name, avatar_url, depart_place_name, depart_lat, depart_lng")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true });
  return (data as ParticipantDepartureRow[] | null) ?? [];
}

/* ----------------------------- AA 费用 ----------------------------- */

export interface ExpenseRow {
  id: number;
  trip_id: number;
  title: string;
  amount: number;
  payer_id: number;
  payer_name: string;
  split_type: "all" | "custom";
  creator_id: number;
  created_at: string;
}

export interface ExpenseWithMembers extends ExpenseRow {
  /** custom 分摊时的成员 user_id 列表；all 时为空数组（按全员动态算） */
  member_ids: number[];
}

export async function listExpenses(tripId: number): Promise<ExpenseWithMembers[]> {
  const client = getSupabaseClient();
  const { data: expenses } = await client
    .from("trip_expenses")
    .select("id, trip_id, title, amount, payer_id, payer_name, split_type, creator_id, created_at")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true });
  const rows = (expenses as ExpenseRow[] | null) ?? [];
  if (rows.length === 0) return [];

  const { data: members } = await client
    .from("trip_expense_members")
    .select("expense_id, user_id")
    .in(
      "expense_id",
      rows.map((r) => r.id),
    );
  const map = new Map<number, number[]>();
  for (const m of (members ?? []) as { expense_id: number; user_id: number }[]) {
    const arr = map.get(m.expense_id) ?? [];
    arr.push(m.user_id);
    map.set(m.expense_id, arr);
  }
  return rows.map((r) => ({ ...r, member_ids: map.get(r.id) ?? [] }));
}

export interface CreateExpenseInput {
  tripId: number;
  title: string;
  amount: number;
  payerId: number;
  payerName: string;
  splitType: "all" | "custom";
  /** custom 时必填且 ≥1 人 */
  memberIds?: number[];
  creatorId: number;
}

export async function createExpense(input: CreateExpenseInput): Promise<ExpenseWithMembers | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trip_expenses")
    .insert({
      trip_id: input.tripId,
      title: input.title,
      amount: input.amount,
      payer_id: input.payerId,
      payer_name: input.payerName,
      split_type: input.splitType,
      creator_id: input.creatorId,
    })
    .select("id, trip_id, title, amount, payer_id, payer_name, split_type, creator_id, created_at")
    .maybeSingle();
  if (error || !data) {
    console.error("[trip-tools] createExpense:", error?.message);
    return null;
  }
  const row = data as ExpenseRow;
  let memberIds: number[] = [];
  if (input.splitType === "custom" && input.memberIds && input.memberIds.length > 0) {
    const uniqueIds = [...new Set(input.memberIds)];
    const { error: memErr } = await client.from("trip_expense_members").insert(
      uniqueIds.map((uid) => ({
        expense_id: row.id,
        trip_id: input.tripId,
        user_id: uid,
      })),
    );
    if (memErr) {
      // 分摊成员写入失败：回滚该费用。否则「custom 费用但 DB 无成员」会被 settleExpenses 降级为全员均摊，账目口径错乱。
      await client.from("trip_expenses").delete().eq("id", row.id);
      console.error("[trip-tools] createExpense members:", memErr.message);
      return null;
    }
    memberIds = uniqueIds;
  }
  return { ...row, member_ids: memberIds };
}

/** 删除费用（级联删分摊成员）；返回是否删除成功 */
export async function deleteExpense(tripId: number, expenseId: number): Promise<boolean> {
  const client = getSupabaseClient();
  const { error } = await client
    .from("trip_expenses")
    .delete()
    .eq("id", expenseId)
    .eq("trip_id", tripId);
  return !error;
}

export interface AaSettlement {
  /** 总支出 */
  total: number;
  /** 每人 user_id → {name, paid 已付, share 应付, balance 差额(正=应收/负=应付)} */
  members: { user_id: number; name: string; paid: number; share: number; balance: number }[];
}

/**
 * 结算：all 费用按当前全员均摊；custom 费用按指定成员均摊（不整除余数计入排序首位）。
 * 已退出旅行的用户若仍是某笔费用的付款人/分摊人，仍保留在结算中（历史账目可追溯）。
 */
export function settleExpenses(expenses: ExpenseWithMembers[], participants: ParticipantRow[]): AaSettlement {
  const memberMap = new Map<number, string>();
  for (const p of participants) if (p.user_id !== null) memberMap.set(p.user_id, p.name);

  const paid = new Map<number, number>();
  const share = new Map<number, number>();
  const ensure = (uid: number, fallbackName: string): void => {
    if (!memberMap.has(uid)) memberMap.set(uid, fallbackName);
    if (!paid.has(uid)) paid.set(uid, 0);
    if (!share.has(uid)) share.set(uid, 0);
  };

  let total = 0;
  for (const e of expenses) {
    total += e.amount;
    ensure(e.payer_id, e.payer_name);
    paid.set(e.payer_id, (paid.get(e.payer_id) ?? 0) + e.amount);

    let splitUserIds: number[];
    if (e.split_type === "custom" && e.member_ids.length > 0) {
      splitUserIds = e.member_ids;
    } else {
      // 全员：以当前参与者为准
      splitUserIds = participants.map((p) => p.user_id).filter((x): x is number => x !== null);
    }
    if (splitUserIds.length === 0) continue;
    const base = Math.floor(e.amount / splitUserIds.length);
    const remainder = e.amount - base * splitUserIds.length;
    splitUserIds.forEach((uid, i) => {
      ensure(uid, memberMap.get(uid) ?? `用户${uid}`);
      share.set(uid, (share.get(uid) ?? 0) + base + (i === 0 ? remainder : 0));
    });
  }

  const allIds = new Set<number>([...paid.keys(), ...share.keys()]);
  const members = [...allIds].map((uid) => {
    const paidVal = paid.get(uid) ?? 0;
    const shareVal = share.get(uid) ?? 0;
    return {
      user_id: uid,
      name: memberMap.get(uid) ?? `用户${uid}`,
      paid: paidVal,
      share: shareVal,
      balance: paidVal - shareVal,
    };
  });
  members.sort((a, b) => b.balance - a.balance);
  return { total, members };
}

/* ----------------------------- 物品清单 ----------------------------- */

export interface ChecklistItemRow {
  id: number;
  trip_id: number;
  name: string;
  category: string;
  checked: boolean;
  source: "template" | "custom";
  creator_id: number | null;
  created_at: string;
}

/** 常用模板（首次打开清单时初始化） */
export const CHECKLIST_TEMPLATE: { name: string; category: string }[] = [
  { name: "身份证", category: "证件财物" },
  { name: "现金/银行卡", category: "证件财物" },
  { name: "充电宝", category: "电子设备" },
  { name: "手机充电线", category: "电子设备" },
  { name: "换洗衣物", category: "衣物" },
  { name: "外套", category: "衣物" },
  { name: "常用药品", category: "药品" },
  { name: "创可贴", category: "药品" },
  { name: "雨伞", category: "其他" },
  { name: "水杯", category: "其他" },
];

export async function listChecklist(tripId: number): Promise<ChecklistItemRow[]> {
  const client = getSupabaseClient();
  const { data } = await client
    .from("trip_checklist_items")
    .select("id, trip_id, name, category, checked, source, creator_id, created_at")
    .eq("trip_id", tripId)
    .order("category", { ascending: true })
    .order("created_at", { ascending: true });
  return (data as ChecklistItemRow[] | null) ?? [];
}

/**
 * 首次进入：若清单为空则写入模板（幂等：再次进入不重复写）
 * 并发安全：靠 trip_checklist_items(trip_id, name) 唯一索引 + upsert(ignoreDuplicates) 兜底，
 * 两个请求同时初始化也只会各写一次，不会产生重复项。
 */
export async function ensureChecklistTemplate(tripId: number, creatorId: number): Promise<ChecklistItemRow[]> {
  const existing = await listChecklist(tripId);
  if (existing.length > 0) return existing;
  const client = getSupabaseClient();
  const { error } = await client.from("trip_checklist_items").upsert(
    CHECKLIST_TEMPLATE.map((t) => ({
      trip_id: tripId,
      name: t.name,
      category: t.category,
      source: "template",
      creator_id: creatorId,
    })),
    { onConflict: "trip_id,name", ignoreDuplicates: true },
  );
  if (error) throw new Error(`初始化清单失败: ${error.message}`);
  return listChecklist(tripId);
}

export async function addChecklistItem(
  tripId: number,
  name: string,
  creatorId: number,
  category = "其他",
): Promise<ChecklistItemRow | null> {
  const client = getSupabaseClient();
  // 同名去重（不区分 source）：已存在则直接复用，避免重复物品
  const { data: existing } = await client
    .from("trip_checklist_items")
    .select("id, trip_id, name, category, checked, source, creator_id, created_at")
    .eq("trip_id", tripId)
    .eq("name", name)
    .limit(1)
    .maybeSingle();
  if (existing) return existing as ChecklistItemRow;
  const { data, error } = await client
    .from("trip_checklist_items")
    .insert({ trip_id: tripId, name, category, source: "custom", creator_id: creatorId })
    .select("id, trip_id, name, category, checked, source, creator_id, created_at")
    .maybeSingle();
  if (error) console.error("[trip-tools] addChecklistItem:", error.message);
  return (data as ChecklistItemRow | null) ?? null;
}

export async function toggleChecklistItem(tripId: number, itemId: number, checked: boolean): Promise<boolean> {
  const client = getSupabaseClient();
  const { error } = await client
    .from("trip_checklist_items")
    .update({ checked })
    .eq("id", itemId)
    .eq("trip_id", tripId);
  return !error;
}

export async function deleteChecklistItem(tripId: number, itemId: number): Promise<boolean> {
  const client = getSupabaseClient();
  const { error } = await client
    .from("trip_checklist_items")
    .delete()
    .eq("id", itemId)
    .eq("trip_id", tripId);
  return !error;
}

/* ----------------------------- 预算 ----------------------------- */

export async function updateTripBudget(tripId: number, budget: number | null): Promise<boolean> {
  const client = getSupabaseClient();
  const { error } = await client.from("trips").update({ budget }).eq("id", tripId);
  return !error;
}

export async function updateTripActualCost(tripId: number, actualCost: number | null): Promise<boolean> {
  const client = getSupabaseClient();
  const { error } = await client.from("trips").update({ actual_cost: actualCost }).eq("id", tripId);
  return !error;
}

/* ----------------------------- 出发提醒 ----------------------------- */

interface DueTripRow {
  id: number;
  poi_id: number;
  title: string | null;
  creator_name: string;
  depart_date: string;
  gather_place_name: string | null;
  gather_at: string | null;
}

/**
 * 扫描「明天出发且未提醒」的旅行，给全部参与者发出发提醒并置 reminder_sent=true。
 * 由定时任务/接口触发（best-effort，失败不抛出）。返回发送的通知条数。
 */
export async function sendDueTripReminders(now = new Date()): Promise<number> {
  const client = getSupabaseClient();
  const day = chinaDateAfter(1, now);

  const { data: trips } = await client
    .from("trips")
    .select("id, poi_id, title, creator_name, depart_date, gather_place_name, gather_at")
    .eq("depart_date", day)
    .eq("reminder_sent", false)
    .eq("status", "open");
  const due = (trips as DueTripRow[] | null) ?? [];
  let sent = 0;

  for (const trip of due) {
    const participants = await listParticipants(trip.id);
    const gatherText = trip.gather_place_name
      ? `，${trip.gather_place_name}${trip.gather_at ? " " + new Date(trip.gather_at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) : ""}集合`
      : "";
    for (const p of participants) {
      if (p.user_id === null) continue;
      await createNotification({
        userId: p.user_id,
        type: "trip_reminder",
        title: "明天就要出发啦",
        body: `「${trip.title ?? trip.creator_name + " 的旅行"}」明天出发${gatherText}，记得检查物品清单、早点休息。`,
        link: `?poi=${trip.poi_id}&trip=${trip.id}`,
      });
      sent += 1;
    }
    await client.from("trips").update({ reminder_sent: true }).eq("id", trip.id);
  }
  return sent;
}
