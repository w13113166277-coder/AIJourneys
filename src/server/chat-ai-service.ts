/**
 * 群聊 AI 旅行助手
 * - 系统账号（openid=system:ai-assistant）作为消息发送者，不占旅行席位、不是参与者
 * - 提问以普通消息入库，AI 回复以助手账号入库，全员可见并计入未读
 * - 上下文 = 旅行信息 + 游玩点 + 关联攻略摘录 + 最近群聊消息，百炼通义千问作答
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { chatText } from "@/server/bailian-service";
import { getTripRow } from "@/server/trips-repo";
import { AI_ASSISTANT_OPENID, listChatMessages, postChatMessage } from "@/server/chat-repo";
import type { ChatMessageItem } from "@/lib/types";

const ASSISTANT_NICKNAME = "AI旅行助手";

const SYSTEM_PROMPT = [
  "你是「AI旅行」App 旅行群聊里的 AI 旅行助手，负责回答群成员关于本次旅行的问题。",
  "用简体中文回答，一般不超过 200 字、最多 400 字；纯文本输出，不要用 Markdown 标题、列表符号或表格，可少量使用 emoji。",
  "回答要具体实用，结合给出的旅行上下文（目的地、出发日期、集合点、预算、攻略与群聊记录）。",
  "天气、票价、营业时间等实时信息必须注明仅供参考，建议出行前再核实；不要编造集合时间与集合地点，上下文没有的信息如实说明。",
  "与旅行无关的问题简短礼貌地引导回本次旅行话题。",
].join("");

let cachedBotId: number | null = null;

/** 确保 AI 助手系统账号存在（幂等，进程内缓存 id） */
export async function ensureAiAssistantUser(): Promise<number> {
  if (cachedBotId != null) return cachedBotId;
  const client = getSupabaseClient();
  const { data: existing } = await client
    .from("users")
    .select("id")
    .eq("openid", AI_ASSISTANT_OPENID)
    .maybeSingle();
  if (existing) {
    cachedBotId = (existing as { id: number }).id;
    return cachedBotId;
  }
  const { data: inserted, error } = await client
    .from("users")
    .insert({ openid: AI_ASSISTANT_OPENID, nickname: ASSISTANT_NICKNAME, avatar_url: null })
    .select("id")
    .single();
  if (error || !inserted) {
    // 并发创建冲突时回查
    const { data: retry } = await client
      .from("users")
      .select("id")
      .eq("openid", AI_ASSISTANT_OPENID)
      .maybeSingle();
    if (!retry) throw new Error(`创建 AI 助手账号失败: ${error?.message ?? "未知"}`);
    cachedBotId = (retry as { id: number }).id;
    return cachedBotId;
  }
  cachedBotId = (inserted as { id: number }).id;
  return cachedBotId;
}

/** 组装旅行上下文（旅行信息 + 游玩点 + 攻略摘录 + 最近群聊） */
async function buildTripContext(tripId: number): Promise<string> {
  const client = getSupabaseClient();
  const trip = await getTripRow(tripId);
  if (!trip) return "";
  const lines: string[] = [];

  const { data: poi } = await client
    .from("pois")
    .select("name, city, address, description")
    .eq("id", trip.poi_id)
    .maybeSingle();
  const p = poi as { name: string; city: string | null; address: string | null; description: string | null } | null;

  lines.push(`【本次旅行】目的地：${p?.name ?? "未知"}（${p?.city ?? ""}${p?.address ? `，${p.address}` : ""}）`);
  lines.push(`出发日期：${trip.depart_date}；人数上限：${trip.max_people}；发起人：${trip.creator_name}`);
  if (trip.gather_place_name) lines.push(`集合点：${trip.gather_place_name}`);
  if (trip.gather_at) {
    const gatherLocal = new Date(trip.gather_at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false });
    lines.push(`集合时间：${gatherLocal}（北京时间）`);
  }
  if (trip.budget != null) lines.push(`人均预算：${trip.budget} 元`);
  if (trip.note) lines.push(`发起人备注：${trip.note.slice(0, 200)}`);
  if (p?.description) lines.push(`目的地简介：${p.description.slice(0, 300)}`);

  if (trip.guide_id != null) {
    const { data: guide } = await client
      .from("guides")
      .select("title, content")
      .eq("id", trip.guide_id)
      .maybeSingle();
    const g = guide as { title: string; content: string } | null;
    if (g) lines.push(`【关联攻略】${g.title}\n${g.content.slice(0, 1500)}`);
  }

  const recent = await listChatMessages(tripId, { limit: 20 });
  const chatLines = recent
    .filter((m) => !m.content.includes("__card__"))
    .map((m) => `${m.user.nickname}：${m.content.slice(0, 120)}`);
  if (chatLines.length > 0) lines.push(`【最近群聊】\n${chatLines.join("\n")}`);

  return lines.join("\n");
}

/**
 * 回答群成员提问：提问入库 → 组装上下文调百炼 → 回复以助手账号入库。
 * AI 调用失败时回复致歉消息（不抛错），保证提问始终有响应。
 */
export async function answerTripQuestion(
  tripId: number,
  question: string,
  asker: { id: number; nickname: string },
): Promise<{ question: ChatMessageItem; answer: ChatMessageItem }> {
  const botId = await ensureAiAssistantUser();
  const questionMsg = await postChatMessage(tripId, asker.id, question);

  let reply: string;
  try {
    const context = await buildTripContext(tripId);
    reply = await chatText({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `${context}\n\n群成员「${asker.nickname}」问：${question}` },
      ],
      maxTokens: 600,
      timeoutMs: 60_000,
    });
  } catch (err) {
    console.error("[chat-ai] 百炼回答失败:", err instanceof Error ? err.message : err);
    reply = "抱歉，我这边暂时无法回答（AI 服务开小差了）🙏 请稍后再问我一次～";
  }

  const answerMsg = await postChatMessage(tripId, botId, reply.trim().slice(0, 500));
  return { question: questionMsg, answer: answerMsg };
}

const SUMMARY_PROMPT = [
  "你是旅行群聊的 AI 助手，请把群聊记录总结成一条简短的群消息。",
  "用简体中文纯文本输出（可用少量 emoji 与换行），不超过 400 字，分三部分：",
  "📌 讨论要点（大家聊了什么、达成了什么共识）；✅ 待办事项（谁需要做什么，含集合/订票等）；❓ 未决问题（还没定论的事项）。",
  "没有内容的部分直接省略；只基于给出的聊天记录，不要编造；开头用「📋 群聊小结」作为第一行。",
].join("");

/** AI 总结群聊：最近 100 条消息 → 要点/待办/未决问题，以助手账号入库 */
export async function summarizeTripChat(tripId: number): Promise<ChatMessageItem> {
  const botId = await ensureAiAssistantUser();
  const recent = await listChatMessages(tripId, { limit: 100 });
  const lines = recent
    .filter((m) => !m.content.includes("__card__") && !m.is_ai)
    .map((m) => `${m.user.nickname}：${m.content.slice(0, 200)}`);
  if (lines.length === 0) {
    return postChatMessage(tripId, botId, "📋 群聊小结\n群里还没有成员发言，暂无可总结的内容～先聊几句或向我提问吧 😊");
  }
  let summary: string;
  try {
    summary = await chatText({
      messages: [
        { role: "system", content: SUMMARY_PROMPT },
        { role: "user", content: `以下是旅行群聊记录（共 ${lines.length} 条）：\n${lines.join("\n")}` },
      ],
      maxTokens: 700,
      timeoutMs: 60_000,
    });
  } catch (err) {
    console.error("[chat-ai] 群聊总结失败:", err instanceof Error ? err.message : err);
    summary = "抱歉，群聊总结暂时生成失败（AI 服务开小差了）🙏 请稍后再试～";
  }
  return postChatMessage(tripId, botId, summary.trim().slice(0, 500));
}