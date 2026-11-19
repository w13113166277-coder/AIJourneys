/**
 * 行后旅行回忆录：行程结束后，聚合旅行信息 / 参与者 / AA 账单 / 旅伴评价 / 群聊记录，
 * 由百炼通义千问生成一篇有温度的图文回忆录（markdown）。只基于真实数据，不编造未发生的情节。
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { chatText } from "@/server/bailian-service";
import { getTripRow } from "@/server/trips-repo";
import { listParticipants, listExpenses, settleExpenses } from "@/server/trip-tools-repo";
import { listChatMessages } from "@/server/chat-repo";
import { extractTitle } from "@/server/guides-service";

export interface TripMemoryStats {
  poi_name: string;
  city: string | null;
  depart_date: string;
  participant_count: number;
  total_cost: number;
  per_person: number;
  budget: number | null;
  ratings: { good: number; neutral: number; bad: number };
  message_count: number;
}

export interface TripMemoryResult {
  title: string;
  markdown: string;
  stats: TripMemoryStats;
}

const MEMORY_SYSTEM = [
  "你是「AI旅行」App 的旅行回忆录作家。一次旅行已经结束，请根据提供的真实资料，写一篇有温度、有画面感的中文回忆录。",
  "要求：1) 以一级标题 # 开头（标题含目的地与情绪，如「西湖秋日·三人同行的慢时光」）；",
  "2) 用 Markdown 分节：## 🌅 旅程速写（一段温暖的开场叙事）、## 📅 那些天（结合攻略与群聊还原行程亮点）、## 💰 账单记忆（AA 总花费/人均，可俏皮地点出谁付得最多）、## 💬 群聊金句（摘录 2-4 条真实群聊原话并简评）、## ⭐ 旅伴评价（好评/中评/差评情况）、## 💛 写在最后（一段收束感言）；",
  "3) 只基于给出的资料写作：温暖的笔触应来自真实的目的地、日期、旅伴、账单与群聊原话，可以渲染气氛，但不得虚构具体对话、动作、物品或感官事件；",
  "4) 群聊金句必须逐字引用真实原话（可截断），不要杜撰；除群聊金句外，任何章节都不得编造引语或署名引言；",
  "5) 旅伴评价只有好评/中评/差评的计数，没有文字内容——严禁编造评价原话、评分理由或谁说了什么；",
  "6) 账单明细中每笔的付款人以资料为准，不得张冠李戴；7) 资料缺失的章节可省略或如实写「这次没有留下记录」；",
  "8) 语气亲切怀旧，适度使用 emoji，总长 600-1200 字。",
].join("\n");

/** 聚合旅行资料 → 生成回忆录（行程结束校验由路由完成） */
export async function generateTripMemory(tripId: number): Promise<TripMemoryResult | null> {
  const trip = await getTripRow(tripId);
  if (!trip) return null;
  const client = getSupabaseClient();

  const { data: poiData } = await client
    .from("pois")
    .select("name, city, description")
    .eq("id", trip.poi_id)
    .maybeSingle();
  const poi = poiData as { name: string; city: string | null; description: string | null } | null;
  const poiName = poi?.name ?? "未知目的地";

  const participants = await listParticipants(tripId);
  const participantCount = participants.length;
  const names = participants.map((p) => p.name);

  const expenses = await listExpenses(tripId);
  const settlement = settleExpenses(expenses, participants);
  const totalCost = trip.actual_cost ?? settlement.total;
  const perPerson = participantCount > 0 ? Math.round(totalCost / participantCount) : 0;
  // 注意：settleExpenses 返回的 members 按 balance（净应收）降序排列，首位不是「垫付最多」的人。
  // 这里按实付额 paid 重新取最大付款人，避免「付得最多」张冠李戴。
  const topPayer = [...settlement.members].sort((a, b) => b.paid - a.paid)[0] ?? null;

  const { data: reviewData } = await client
    .from("guide_reviews")
    .select("rating")
    .eq("trip_id", tripId);
  const ratings = { good: 0, neutral: 0, bad: 0 };
  for (const r of (reviewData ?? []) as { rating: "good" | "neutral" | "bad" }[]) {
    if (r.rating in ratings) ratings[r.rating] += 1;
  }

  const messages = await listChatMessages(tripId, { limit: 100 });
  const chatLines = messages
    .filter((m) => !m.content.includes("__card__") && !m.is_ai)
    .map((m) => `${m.user.nickname}：${m.content.slice(0, 150)}`);

  const lines: string[] = [];
  lines.push(`【目的地】${poiName}（${poi?.city ?? ""}）`);
  if (poi?.description) lines.push(`目的地简介：${poi.description.slice(0, 200)}`);
  lines.push(`【出发日期】${trip.depart_date}`);
  lines.push(`【发起人】${trip.creator_name}`);
  lines.push(`【旅伴】共 ${participantCount} 人：${names.join("、") || "（无记录）"}`);
  if (trip.gather_place_name) lines.push(`【集合点】${trip.gather_place_name}`);
  if (trip.note) lines.push(`【发起人备注】${trip.note.slice(0, 200)}`);
  lines.push(`【AA 账单】总花费 ${totalCost} 元，人均约 ${perPerson} 元${trip.budget != null ? `（出发前人均预算 ${trip.budget} 元）` : ""}`);
  if (topPayer && topPayer.paid > 0) lines.push(`付得最多的是 ${topPayer.name}（垫付 ${topPayer.paid} 元）`);
  if (expenses.length > 0) {
    lines.push(`消费明细（付款人以括号为准）：${expenses.slice(0, 12).map((e) => `${e.title} ${e.amount}元（${e.payer_name}付）`).join("；")}`);
  }
  lines.push(`【旅伴评价】好评 ${ratings.good} 条 · 中评 ${ratings.neutral} 条 · 差评 ${ratings.bad} 条（评价仅有计数，无文字内容）`);

  if (trip.guide_id != null) {
    const { data: guideData } = await client
      .from("guides")
      .select("title, content")
      .eq("id", trip.guide_id)
      .maybeSingle();
    const g = guideData as { title: string; content: string } | null;
    if (g) lines.push(`【关联攻略】${g.title}\n${g.content.slice(0, 1200)}`);
  }
  if (chatLines.length > 0) {
    lines.push(`【群聊记录（共 ${chatLines.length} 条，供摘录金句）】\n${chatLines.slice(0, 60).join("\n")}`);
  }

  const raw = await chatText({
    messages: [
      { role: "system", content: MEMORY_SYSTEM },
      { role: "user", content: lines.join("\n") },
    ],
    maxTokens: 2500,
    timeoutMs: 100_000,
  });
  const markdown = raw.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  const title = extractTitle(markdown, `${poiName}旅行回忆录`);

  return {
    title,
    markdown,
    stats: {
      poi_name: poiName,
      city: poi?.city ?? null,
      depart_date: trip.depart_date,
      participant_count: participantCount,
      total_cost: totalCost,
      per_person: perPerson,
      budget: trip.budget,
      ratings,
      message_count: chatLines.length,
    },
  };
}