/**
 * AI 旅行管家：多轮对话收敛出行参数（目的地/天数/日期/预算/偏好）
 * 收敛就绪后把目的地解析为库内游玩点（找不到则建自定义点），返回 spec 供前端流式生成攻略。
 */
import "server-only";
import { chatText, BailianRemoteError } from "@/server/bailian-service";
import { findPoiByName, createCustomPoi } from "@/server/pois-repo";
import { GUIDE_TAG_KEYS } from "@/lib/guide-tags";

export interface PlanTurn {
  role: "user" | "assistant";
  content: string;
}

export interface PlanSpec {
  poi_id: number;
  poi_name: string;
  city: string;
  days: number;
  travel_date: string | null;
  budget: number | null;
  tags: string[];
}

export interface PlanChatResult {
  reply: string;
  ready: boolean;
  spec: PlanSpec | null;
}

const BUTLER_SYSTEM = [
  "你是「AI 旅行管家」，通过多轮对话帮用户收敛出行参数，最终交由系统生成一份个性化攻略。",
  "对话风格：亲切、简洁、高效，每次只问 1-2 个最关键的问题，不要一次性罗列所有问题，不要长篇大论。",
  "需要收敛的参数：目的地（具体游玩点名称）、天数（1-10，必须）、出发日期（可选）、人均预算（可选）、出行偏好（可选，从 kids带娃/elder带老人/photo出片/food美食/chill慢游/rush特种兵 中选最多 3 个）。",
  "规则：1) 目的地与天数是必须的，其余可选；用户没提到的可选参数最多轻问一次，不要反复追问；",
  "2) 当目的地和天数已明确（可选参数用户已给出或表示无所谓/随便），即视为 ready=true；",
  "3) 目的地尽量落到一个具体游玩点名称（如「西湖」「灵隐寺」）；若用户只说城市，推荐该城市一个代表性游玩点作为主目的地并写入 destination；",
  "4) 不要编造游玩点信息，不要在本轮直接写攻略正文（攻略由后续步骤生成），reply 只用于对话与确认；ready=true 时 reply 用一句简短确认（如「好的，这就为你规划西湖 2 天的出片之旅！」），不要再追问。",
  "严格只输出一个 JSON 对象，不要 markdown 代码块或任何解释：",
  '{"reply":"给用户的自然语言回复（≤200字）","ready":false,"destination":"已明确的目的地游玩点名称，未明确则空字符串","city":"目的地城市，未知则空字符串","days":0,"travel_date":"YYYY-MM-DD 或空字符串","budget":0,"tags":["偏好key"]}',
  "ready=true 时 destination 必须非空、days 必须为 1-10 整数；budget 为整数元（未知填 0），tags 为上述 key 数组（可空），travel_date 未知填空字符串。",
].join("\n");

interface PlanParsed {
  reply: string;
  ready: boolean;
  destination: string;
  city: string;
  days: number;
  travel_date: string;
  budget: number;
  tags: string[];
}

function parsePlan(raw: string): PlanParsed {
  const cleaned = raw.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new BailianRemoteError("管家回复解析失败，请重试", 502);
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    throw new BailianRemoteError("管家回复解析失败，请重试", 502);
  }
  const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const num = (v: unknown): number => {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && /^\d+$/.test(v.trim())) return Number(v.trim());
    return 0;
  };
  const date = str(obj.travel_date, 10);
  const tags = Array.isArray(obj.tags)
    ? obj.tags.filter((x): x is string => typeof x === "string" && GUIDE_TAG_KEYS.includes(x)).slice(0, 3)
    : [];
  return {
    reply: str(obj.reply, 400) || "请告诉我你想去哪里、玩几天，我来帮你规划。",
    ready: obj.ready === true,
    destination: str(obj.destination, 64),
    city: str(obj.city, 64),
    days: Math.round(num(obj.days)),
    travel_date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "",
    budget: Math.round(num(obj.budget)),
    tags,
  };
}

/** 目的地解析：优先库内游玩点，找不到则建自定义点（地理编码补坐标，幂等） */
async function resolveDestination(name: string, city: string): Promise<{ id: number; name: string; city: string }> {
  const found = await findPoiByName(name, city || null);
  if (found) return { id: found.id, name: found.name, city: found.city };
  const created = await createCustomPoi({ name, city: city || null });
  return { id: created.id, name: created.name, city: created.city };
}

/** 管家多轮对话：传入完整对话线程，返回回复与（就绪时）出行 spec */
export async function planChat(messages: PlanTurn[]): Promise<PlanChatResult> {
  const raw = await chatText({
    messages: [
      { role: "system", content: BUTLER_SYSTEM },
      ...messages.slice(-20).map((m) => ({ role: m.role, content: m.content })),
    ],
    maxTokens: 800,
    timeoutMs: 60_000,
  });
  const p = parsePlan(raw);
  if (!p.ready || !p.destination || p.days < 1) {
    return { reply: p.reply, ready: false, spec: null };
  }
  const days = Math.min(10, Math.max(1, p.days));
  const poi = await resolveDestination(p.destination, p.city);
  const spec: PlanSpec = {
    poi_id: poi.id,
    poi_name: poi.name,
    city: poi.city,
    days,
    travel_date: p.travel_date || null,
    budget: p.budget > 0 ? Math.min(1_000_000, p.budget) : null,
    tags: p.tags,
  };
  return { reply: p.reply, ready: true, spec };
}