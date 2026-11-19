/**
 * 灵感图变主题攻略：审美解构 → 库内游玩点匹配 → 主题攻略生成
 * 1. qwen-vl 解构图片氛围（vibe/mood/elements/season/palette/关键词/城市）
 * 2. 按关键词与城市匹配库内推荐游玩点（命中打分，最多 3 个）
 * 3. 以最佳匹配目的地生成有审美质感的主题攻略 markdown
 */
import "server-only";
import { visionText, chatText, BailianRemoteError } from "@/server/bailian-service";
import { matchPoisForInspiration, type PoiRow } from "@/server/pois-repo";
import { extractTitle } from "@/server/guides-service";

export interface InspirationVibe {
  vibe: string;
  mood: string;
  elements: string[];
  season: string;
  palette: string;
  scene_keywords: string[];
  suggested_cities: string[];
}

export interface InspirationPoi {
  id: number;
  name: string;
  city: string;
  image: string | null;
  description: string | null;
}

export interface InspirationResult {
  vibe: InspirationVibe;
  pois: InspirationPoi[];
  title: string | null;
  markdown: string | null;
  days: number;
  budget: number | null;
}

const VIBE_SYSTEM =
  "你是旅行审美解构助手。分析图片的旅行美学氛围，严格只输出一个 JSON 对象，不要输出任何解释或 markdown 代码块。";

const VIBE_PROMPT = [
  "解构这张图片的旅行氛围，输出 JSON：",
  '{"vibe":"一句话氛围概括(≤30字)","mood":"情绪基调(如 治愈/辽阔/烟火气/禅意)",',
  '"elements":["画面核心元素3-5个，如 茶园/晨雾/石巷"],"season":"最佳季节(如 春季/秋季)",',
  '"palette":"主色调描述(≤20字)","scene_keywords":["用于匹配目的地的关键词3-6个，如 西湖/古镇/雪山/海岛/梯田"],',
  '"suggested_cities":["画面可能对应的中国城市0-2个，不确定则空数组"]}。',
  "关键词要具体可匹配（景点/地貌/场景类型），不要输出抽象形容词。",
].join("");

function parseVibe(raw: string): InspirationVibe {
  const cleaned = raw.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new BailianRemoteError("图片氛围解析失败，请换一张更清晰的风景图", 502);
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    throw new BailianRemoteError("图片氛围解析失败，请换一张更清晰的风景图", 502);
  }
  const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const arr = (v: unknown, max: number): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim().slice(0, 20)).slice(0, max) : [];
  const vibe = str(obj.vibe, 30);
  if (!vibe) throw new BailianRemoteError("未能解构图片氛围，请换一张旅行风景图", 502);
  return {
    vibe,
    mood: str(obj.mood, 20),
    elements: arr(obj.elements, 5),
    season: str(obj.season, 12),
    palette: str(obj.palette, 20),
    scene_keywords: arr(obj.scene_keywords, 6),
    suggested_cities: arr(obj.suggested_cities, 2),
  };
}

const THEME_SYSTEM = [
  "你是主题旅行攻略作家，文风有审美质感、具体可执行。",
  "根据给定的旅行氛围解构与目的地，写一份主题攻略 markdown（以一级标题 # 开头），不要输出解释或代码块。",
  "结构：## 氛围解读（呼应画面元素，说明为什么值得去）/ ## 每日行程（把画面元素落到具体时间点与地点）/ ## 出片建议（对应色调与元素的机位、时段）/ ## 实用贴士。",
  "只使用给定目的地的真实信息，不要编造不存在的景点；预算与天数按要求体现。",
].join("");

export async function guideFromInspiration(
  imageDataUrl: string,
  opts: { days: number; budget: number | null },
): Promise<InspirationResult> {
  const raw = await visionText({
    imageDataUrl,
    system: VIBE_SYSTEM,
    prompt: VIBE_PROMPT,
    maxTokens: 800,
    timeoutMs: 60_000,
  });
  const vibe = parseVibe(raw);

  const matched: PoiRow[] = await matchPoisForInspiration(vibe.scene_keywords, vibe.suggested_cities, 3);
  const pois: InspirationPoi[] = matched.map((p) => ({
    id: p.id,
    name: p.name,
    city: p.city,
    image: p.image,
    description: p.description,
  }));
  if (pois.length === 0) {
    return { vibe, pois: [], title: null, markdown: null, days: opts.days, budget: opts.budget };
  }

  const best = matched[0];
  const poiBrief = matched
    .map((p) => `- ${p.name}（${p.city}）${p.description ? `：${p.description.slice(0, 120)}` : ""}`)
    .join("\n");
  const userPrompt = [
    `【氛围解构】氛围：${vibe.vibe}；基调：${vibe.mood}；元素：${vibe.elements.join("、")}；季节：${vibe.season}；色调：${vibe.palette}`,
    `【目的地】\n${poiBrief}`,
    `【要求】${opts.days} 天行程${opts.budget != null ? `，人均预算 ¥${opts.budget}` : ""}。主目的地为「${best.name}」，其余可作为顺路延伸。`,
    `标题格式：# {主题名}·${best.name}${opts.days}日主题攻略`,
  ].join("\n");

  const markdown = await chatText({
    messages: [
      { role: "system", content: THEME_SYSTEM },
      { role: "user", content: userPrompt },
    ],
    maxTokens: 4000,
    timeoutMs: 120_000,
  });
  const cleaned = markdown.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (cleaned.length < 30) throw new BailianRemoteError("主题攻略生成失败，请重试", 502);
  const title = extractTitle(cleaned, `${vibe.vibe}·${best.name}${opts.days}日主题攻略`);
  return { vibe, pois, title, markdown: cleaned, days: opts.days, budget: opts.budget };
}