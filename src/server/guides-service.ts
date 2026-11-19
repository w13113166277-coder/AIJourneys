/**
 * AI 攻略生成编排：游玩点 + 日期/天数/预算 → 优化提示词 → 飞猪 fliggy_ai_search（优先）/ 百炼通义千问（回退）→ 结构化结果
 */
import "server-only";
import { aiSearchGuide, isFlyaiConfigured, FlyaiRemoteError, FlyaiConfigError } from "@/server/flyai-service";
import { chatText, generateGuideMarkdown, isBailianConfigured, BailianRemoteError } from "@/server/bailian-service";
import { listPoisByCity, type PoiRow } from "@/server/pois-repo";
import type { GeneratedGuide } from "@/lib/types";
import { guideTagPrompts } from "@/lib/guide-tags";

/** 根据游玩点与出行参数优化提示词 */
export function buildGuidePrompt(
  poi: PoiRow,
  opts: { travelDate: string; days: number; budget: number | null; tags?: string[]; outline?: string },
): string {
  const parts: string[] = [
    `请为我制定一份「${poi.name}」的${opts.days}日游旅行攻略`,
    `（目的地：${poi.city}${poi.address ? `，地址：${poi.address}` : ""}）`,
    `，出发日期 ${opts.travelDate}`,
  ];
  if (opts.budget != null && opts.budget > 0) {
    parts.push(`，全程人均预算约 ${opts.budget} 元`);
  }
  const tagPrompts = guideTagPrompts(opts.tags ?? []);
  if (tagPrompts.length > 0) {
    parts.push(`。出行场景硬约束（必须严格遵守，体现在每日安排中）：${tagPrompts.join("；")}`);
  }
  parts.push(
    "。要求：1) 按天给出行程安排（上午/下午/晚上），包含景点游览顺序与游玩时长建议；",
    "2) 给出当地美食与餐厅推荐；3) 住宿区域建议；4) 门票、交通、餐饮的费用预估；",
    "5) 实用小贴士（最佳游览时间、预约提醒、避坑指南）。用 Markdown 标题与列表排版。",
  );
  if (opts.outline?.trim()) {
    parts.push(
      `\n\n【已确认的每日大纲】请严格按以下大纲展开为完整攻略，可丰富细节、补充美食住宿与贴士，但不要改变大纲的每日安排与游览顺序：\n${opts.outline.trim()}`,
    );
  }
  return parts.join("");
}

/** 从 AI 返回的 Markdown 中提取标题（首个 # 标题），失败则用兜底标题 */
export function extractTitle(markdown: string, fallback: string): string {
  const m = markdown.match(/^#\s+(.+)$/m);
  const t = m?.[1]?.trim();
  if (t && t.length <= 60) return t;
  return fallback;
}

const REVISE_SYSTEM = [
  "你是旅行攻略修改助手。用户会给出一份 Markdown 攻略和一条修改要求。",
  "请按要求修改攻略：只调整与要求相关的部分，其余内容、结构与风格保持不变。",
  "输出修改后的完整 Markdown 攻略（以一级标题 # 开头），不要输出任何解释、前言或代码块包裹。",
  "修改要求与攻略内容冲突时以修改要求为准；要求不明确时做最合理的保守修改；输出保持简洁明了、不冗余。",
].join("");

/** 对话式修改攻略（自然语言指令局部重写）：返回完整新 markdown 与标题 */
export async function reviseGuideMarkdown(
  markdown: string,
  instruction: string,
): Promise<{ title: string; markdown: string }> {
  const revised = await chatText({
    messages: [
      { role: "system", content: REVISE_SYSTEM },
      { role: "user", content: `【原攻略】\n${markdown}\n\n【修改要求】\n${instruction}` },
    ],
    maxTokens: 6000,
    timeoutMs: 100_000,
  });
  const cleaned = revised.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (cleaned.length < 10) throw new BailianRemoteError("AI 未返回有效内容，请重试", 502);
  const oldTitle = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? "旅行攻略";
  return { title: extractTitle(cleaned, oldTitle), markdown: cleaned };
}

/* ------------------------- 行程应急重排（行中突发一键重排剩余行程） ------------------------- */

const REPLAN_SYSTEM = [
  "你是旅行行程应急调度助手。用户正在旅行途中遇到突发状况，需要你在尽量保留原计划的前提下，快速重排受影响的行程。",
  "规则：1) 只调整受突发状况影响的部分（若指定「从第 N 天起」，则第 N 天之前保持不变），其余内容、结构与风格尽量保留；",
  "2) 给出可立即执行的替代安排：就近替代景点 / 室内备选 / 调整游览顺序 / 压缩或顺延，并说明交通与时间可行性；",
  "3) 不编造不存在的景点或店铺，替代方案要贴合原目的地城市；4) 语气安抚务实，突出「现在该怎么办」。",
  "严格按以下格式输出（分隔符独占一行，不要代码块包裹，不要输出格式以外的解释）：",
  "【调整说明】",
  "（≤120 字，概述改了什么、为什么这样改）",
  "【重排攻略】",
  "（完整 Markdown 攻略，以一级标题 # 开头）",
].join("\n");

/** 行程应急重排：原攻略 + 突发状况 → 重排后的完整 markdown + 调整说明 */
export async function replanGuideMarkdown(
  markdown: string,
  opts: { disruption: string; fromDay?: number; condition?: string },
): Promise<{ title: string; markdown: string; changes_summary: string }> {
  const parts: string[] = [`【原攻略】\n${markdown}`, `\n【突发状况】${opts.disruption.trim()}`];
  if (opts.fromDay != null && opts.fromDay >= 1) {
    parts.push(`\n【影响范围】从第 ${opts.fromDay} 天起重排，第 ${opts.fromDay} 天之前保持不变`);
  }
  if (opts.condition?.trim()) parts.push(`\n【当前约束】${opts.condition.trim()}`);
  const raw = await chatText({
    messages: [
      { role: "system", content: REPLAN_SYSTEM },
      { role: "user", content: parts.join("") },
    ],
    maxTokens: 6000,
    timeoutMs: 100_000,
  });
  const text = raw.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  const marker = "【重排攻略】";
  const idx = text.indexOf(marker);
  const summary = idx >= 0 ? text.slice(0, idx).replace("【调整说明】", "").trim() : "";
  const body = (idx >= 0 ? text.slice(idx + marker.length) : text).trim();
  const cleaned = body.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (cleaned.length < 10) throw new BailianRemoteError("AI 未返回有效内容，请重试", 502);
  const oldTitle = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? "旅行攻略";
  return {
    title: extractTitle(cleaned, oldTitle),
    markdown: cleaned,
    changes_summary: summary || "已根据突发状况重排受影响的行程。",
  };
}

/* ------------------------- 城市主题故事漫游（一条主题线串起城市游玩点） ------------------------- */

export interface StoryWalkPoi {
  id: number;
  name: string;
  city: string;
  image: string | null;
  description: string | null;
}

export interface StoryWalkResult {
  city: string;
  theme: string;
  days: number;
  pois: StoryWalkPoi[];
  title: string | null;
  markdown: string | null;
}

const STORY_WALK_SYSTEM = [
  "你是城市故事漫游作家，擅长把一座城的游玩点串成有叙事感的主题漫步路线。",
  "根据给定城市、主题与库内真实游玩点，写一份故事漫游 markdown（以一级标题 # 开头），不要输出解释或代码块。",
  "结构：## 主题缘起（点出城市与主题的精神内核，为什么这条线值得走）/ ## 漫游路线（按天分段，把游玩点串成有起承转合的故事线，每站给出停留时长、看点与一句故事旁白）/ ## 故事彩蛋（与主题相关的史实/传说/名人轶事，史实与传说须区分，不确定的标注「相传」）/ ## 出片与贴士（机位时段、交通衔接、避坑提醒）。",
  "只使用给定游玩点的真实信息，不要编造不存在的景点或店铺；路线顺序兼顾地理就近与叙事节奏，天数按要求分配；行文简洁明了、重点突出，避免堆砌形容词与空泛抒情。",
].join("");

/** 城市主题故事漫游：城市+主题+天数 → 锚定库内游玩点 → 叙事漫游 markdown */
export async function generateStoryWalk(city: string, theme: string, days: number): Promise<StoryWalkResult> {
  const matched = await listPoisByCity(city, 8);
  const pois: StoryWalkPoi[] = matched.map((p) => ({
    id: p.id,
    name: p.name,
    city: p.city,
    image: p.image,
    description: p.description,
  }));
  if (pois.length === 0) {
    return { city, theme, days, pois: [], title: null, markdown: null };
  }
  const poiBrief = matched
    .map((p) => `- ${p.name}（${p.category_tab}）${p.description ? `：${p.description.slice(0, 100)}` : ""}`)
    .join("\n");
  const userPrompt = [
    `【城市】${city}`,
    `【主题】${theme}`,
    `【天数】${days} 天`,
    `【可用游玩点（只能使用这些真实地点，按主题串联成漫游路线）】\n${poiBrief}`,
    `标题格式：# ${theme}·${city}${days}日故事漫游`,
  ].join("\n");
  const markdown = await chatText({
    messages: [
      { role: "system", content: STORY_WALK_SYSTEM },
      { role: "user", content: userPrompt },
    ],
    maxTokens: 4000,
    timeoutMs: 120_000,
  });
  const cleaned = markdown.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (cleaned.length < 30) throw new BailianRemoteError("故事漫游生成失败，请重试", 502);
  const title = extractTitle(cleaned, `${theme}·${city}${days}日故事漫游`);
  return { city, theme, days, pois, title, markdown: cleaned };
}

/* ------------------------- 收藏夹一键成行（多个收藏点 AI 串联多日行程） ------------------------- */

export interface FavoritesTripResult {
  title: string | null;
  markdown: string | null;
  pois: StoryWalkPoi[];
  days: number;
  budget: number | null;
}

const FAVORITES_SYSTEM = [
  "你是旅行行程规划师，擅长把用户收藏的多个游玩点串联成地理顺路、节奏合理的多日行程。",
  "根据给定收藏游玩点与出行参数，写一份完整 markdown 攻略（以一级标题 # 开头），不要输出解释或代码块。",
  "规则：1) 按地理就近与游览节奏把游玩点分配到每天，减少折返；跨城市时说明城际交通与衔接；",
  "2) 每天按上午/下午/晚上给出游览顺序、时长与交通方式；3) 含当地美食、住宿区域建议、门票/交通/餐饮费用预估与实用贴士；",
  "4) 只使用给定游玩点的真实信息，不编造不存在的景点或店铺；收藏点较多而天数不足时，优先保留最值得的并说明取舍；内容简洁明了、重点突出，避免冗余空话。",
].join("");

/** 收藏夹一键成行：多个收藏游玩点 + 出行参数 → 地理顺路的多日行程 markdown */
export async function generateGuideFromPois(
  rows: PoiRow[],
  opts: { travelDate: string; days: number; budget: number | null; tags?: string[] },
): Promise<FavoritesTripResult> {
  const pois: StoryWalkPoi[] = rows.map((p) => ({
    id: p.id,
    name: p.name,
    city: p.city,
    image: p.image,
    description: p.description,
  }));
  if (pois.length === 0) {
    return { title: null, markdown: null, pois: [], days: opts.days, budget: opts.budget };
  }
  const brief = rows
    .map((p) => {
      const coord = p.lat && p.lng ? ` [${p.lat},${p.lng}]` : "";
      return `- ${p.name}（${p.city}·${p.category_tab}）${p.description ? `：${p.description.slice(0, 100)}` : ""}${coord}`;
    })
    .join("\n");
  const parts: string[] = [
    `请把我收藏的以下游玩点串联成一份 ${opts.days} 天的旅行攻略，出发日期 ${opts.travelDate}。`,
    `【收藏游玩点】\n${brief}`,
  ];
  if (opts.budget != null && opts.budget > 0) parts.push(`【人均预算】约 ${opts.budget} 元`);
  const tagPrompts = guideTagPrompts(opts.tags ?? []);
  if (tagPrompts.length > 0) parts.push(`【出行场景硬约束（必须严格遵守，体现在每日安排中）】${tagPrompts.join("；")}`);
  parts.push(`标题格式：# 收藏之旅·${opts.days}日行程`);
  const markdown = await chatText({
    messages: [
      { role: "system", content: FAVORITES_SYSTEM },
      { role: "user", content: parts.join("\n\n") },
    ],
    maxTokens: 5000,
    timeoutMs: 120_000,
  });
  const cleaned = markdown.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (cleaned.length < 30) throw new BailianRemoteError("收藏行程生成失败，请重试", 502);
  const title = extractTitle(cleaned, `收藏之旅·${opts.days}日行程`);
  return { title, markdown: cleaned, pois, days: opts.days, budget: opts.budget };
}

/** 飞猪优先、失败回退百炼的攻略生成（统一 AI 调用规则） */
export async function generateGuideWithFlyaiFirst(prompt: string): Promise<string> {
  const flyaiReady = await isFlyaiConfigured();
  const bailianReady = await isBailianConfigured();
  if (flyaiReady) {
    try {
      const { markdown } = await aiSearchGuide(prompt);
      return markdown;
    } catch (err) {
      console.error("[guides] 飞猪攻略生成失败，回退百炼:", err instanceof Error ? err.message : String(err));
      if (!bailianReady) {
        throw new FlyaiRemoteError("飞猪攻略生成失败，请稍后重试", -32001);
      }
    }
  }
  if (bailianReady) {
    return await generateGuideMarkdown(prompt);
  }
  throw new FlyaiConfigError("AI 攻略功能暂未开放，请稍后再来");
}

/** 生成攻略（不落库；保存需登录走 createGuide） */
export async function generateGuide(
  poi: PoiRow,
  opts: { travelDate: string; days: number; budget: number | null; tags?: string[] },
): Promise<GeneratedGuide> {
  const prompt = buildGuidePrompt(poi, opts);
  const markdown = await generateGuideWithFlyaiFirst(prompt);
  const title = extractTitle(markdown, `${poi.name}${opts.days}日攻略`);
  return {
    title,
    markdown,
    poi_id: poi.id,
    travel_date: opts.travelDate,
    days: opts.days,
    budget: opts.budget,
  };
}

/* ------------------------- 大纲先行（先确认每日大纲，再展开完整攻略） ------------------------- */

const OUTLINE_SYSTEM = [
  "你是一位中文旅行规划师。用户给出目的地与出行参数，你只输出「每日行程大纲」，不要写完整攻略。",
  "格式：以 # 标题开头，每天一个 ## 二级标题（## 第 N 天 · 当日主题），下含上午/下午/晚上三条要点（每条一句话，点明地点与活动）。",
  "大纲要精简可扫读，总长控制在 400 字以内；遵守用户给出的出行场景硬约束；不要编造不存在的景点。",
].join("");

/** 生成每日大纲（快速，供用户确认后再展开全文） */
export async function generateOutline(
  poi: PoiRow,
  opts: { travelDate: string; days: number; budget: number | null; tags?: string[]; note?: string },
): Promise<string> {
  const parts: string[] = [
    `目的地：「${poi.name}」（${poi.city}${poi.address ? `，地址：${poi.address}` : ""}）`,
    `出发日期 ${opts.travelDate}，行程 ${opts.days} 天`,
  ];
  if (opts.budget != null && opts.budget > 0) parts.push(`人均预算约 ${opts.budget} 元`);
  const tagPrompts = guideTagPrompts(opts.tags ?? []);
  if (tagPrompts.length > 0) parts.push(`出行场景硬约束：${tagPrompts.join("；")}`);
  if (opts.note?.trim()) parts.push(`用户对大纲的调整要求：${opts.note.trim()}`);
  parts.push("请输出每日行程大纲。");
  const raw = await chatText({
    messages: [
      { role: "system", content: OUTLINE_SYSTEM },
      { role: "user", content: parts.join("\n") },
    ],
    maxTokens: 1200,
    timeoutMs: 60_000,
  });
  return raw.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
}

/** 自定义攻略模板字段（用户按模板填写） */
export interface CustomGuideTemplate {
  dailyPlan: string; // 每日行程安排
  transport?: string; // 交通方式
  accommodation?: string; // 住宿建议
  tips?: string; // 注意事项
  reason?: string; // 推荐理由
}

/** 把自定义模板字段拼装为统一 markdown 存储格式 */
export function buildCustomGuideMarkdown(
  poiName: string,
  opts: { travelDate?: string | null; days: number; budget: number | null; template: CustomGuideTemplate },
): string {
  const lines: string[] = [`# ${poiName}${opts.days}日游玩攻略`, ""];
  const meta: string[] = [];
  if (opts.travelDate) meta.push(`**出发日期**：${opts.travelDate}`);
  meta.push(`**行程天数**：${opts.days} 天`);
  if (opts.budget != null && opts.budget > 0) meta.push(`**人均预算**：${opts.budget} 元`);
  lines.push(meta.join(" ｜ "), "");
  lines.push("## 📅 每日行程", "", opts.template.dailyPlan.trim(), "");
  if (opts.template.transport?.trim()) {
    lines.push("## 🚗 交通方式", "", opts.template.transport.trim(), "");
  }
  if (opts.template.accommodation?.trim()) {
    lines.push("## 🏨 住宿建议", "", opts.template.accommodation.trim(), "");
  }
  if (opts.template.tips?.trim()) {
    lines.push("## ⚠️ 注意事项", "", opts.template.tips.trim(), "");
  }
  if (opts.template.reason?.trim()) {
    lines.push("## 💛 推荐理由", "", opts.template.reason.trim(), "");
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/* ------------------------- 三方案对比生成（省钱/舒适/享受） ------------------------- */

export interface GuidePlan {
  key: "save" | "comfort" | "luxury";
  label: string;
  emoji: string;
  title: string;
  markdown: string;
}

export interface GuidePlansResult {
  comparison: string;
  recommended: GuidePlan["key"];
  reason: string;
  plans: GuidePlan[];
  poi_id: number;
  travel_date: string;
  days: number;
  budget: number | null;
}

const PLAN_META: Record<GuidePlan["key"], { label: string; emoji: string }> = {
  save: { label: "省钱版", emoji: "💰" },
  comfort: { label: "舒适版", emoji: "🌿" },
  luxury: { label: "享受版", emoji: "✨" },
};

const PLANS_SYSTEM = [
  "你是一位经验丰富的中文旅行规划师。用户给出目的地与出行参数，你需要产出三档可执行方案：省钱版、舒适版、享受版。",
  "三档差异体现在住宿档次、交通方式、餐饮标准与行程节奏上，但都必须是同一目的地的完整可执行攻略。",
  "严格按以下格式输出（分隔符独占一行，不要包裹代码块，不要输出格式以外的解释）：",
  "【对比】",
  "（一个 Markdown 表格，列：维度|省钱版|舒适版|享受版；行：人均预算|住宿|交通|餐饮|行程节奏|适合人群）",
  "【推荐】",
  "（只写一个词：save 或 comfort 或 luxury）",
  "【理由】",
  "（一段话说明为什么推荐这一档，结合用户预算与场景）",
  "【方案:save】",
  "（省钱版完整攻略，以 # 标题开头，含每日行程/美食/住宿/费用预估/贴士）",
  "【方案:comfort】",
  "（舒适版完整攻略，同上结构）",
  "【方案:luxury】",
  "（享受版完整攻略，同上结构）",
  "费用预估要合理且三档拉开差距；每档方案内容简洁明了、重点突出，避免冗余空话；不要编造不存在的景点或店铺。",
].join("\n");

/** 组装三方案提示词（复用目的地/参数/场景硬约束） */
export function buildPlansPrompt(
  poi: PoiRow,
  opts: { travelDate: string; days: number; budget: number | null; tags?: string[] },
): string {
  const parts: string[] = [
    `目的地：「${poi.name}」（${poi.city}${poi.address ? `，地址：${poi.address}` : ""}）`,
    `出发日期 ${opts.travelDate}，行程 ${opts.days} 天`,
  ];
  if (opts.budget != null && opts.budget > 0) parts.push(`人均预算约 ${opts.budget} 元`);
  const tagPrompts = guideTagPrompts(opts.tags ?? []);
  if (tagPrompts.length > 0) parts.push(`出行场景硬约束（三档都要遵守）：${tagPrompts.join("；")}`);
  parts.push("请按系统要求的格式输出三档方案与对比推荐。");
  return parts.join("\n");
}

/** 从模型输出中按分隔符解析三方案（容错：缺失部分降级，至少 1 个方案才算成功） */
export function parsePlansResult(
  raw: string,
  poi: PoiRow,
  opts: { travelDate: string; days: number; budget: number | null },
): GuidePlansResult | null {
  const text = raw.replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  const section = (start: string, ends: string[]): string => {
    const i = text.indexOf(start);
    if (i < 0) return "";
    const body = text.slice(i + start.length);
    let cut = body.length;
    for (const e of ends) {
      const j = body.indexOf(e);
      if (j >= 0 && j < cut) cut = j;
    }
    return body.slice(0, cut).trim();
  };
  const allMarkers = ["【对比】", "【推荐】", "【理由】", "【方案:save】", "【方案:comfort】", "【方案:luxury】"];
  const comparison = section("【对比】", allMarkers.filter((m) => m !== "【对比】"));
  const recRaw = section("【推荐】", allMarkers.filter((m) => m !== "【推荐】")).toLowerCase();
  const reason = section("【理由】", allMarkers.filter((m) => m !== "【理由】"));

  const plans: GuidePlan[] = [];
  for (const key of ["save", "comfort", "luxury"] as const) {
    const md = section(`【方案:${key}】`, allMarkers.filter((m) => m !== `【方案:${key}】`));
    if (md.length < 30) continue;
    const title = extractTitle(md, `${poi.name}${opts.days}日${PLAN_META[key].label}攻略`);
    plans.push({ key, ...PLAN_META[key], title, markdown: md });
  }
  if (plans.length === 0) return null;

  const recommended: GuidePlan["key"] =
    recRaw.includes("save") ? "save" : recRaw.includes("luxury") ? "luxury" : recRaw.includes("comfort") ? "comfort" : plans[0].key;

  return {
    comparison: comparison || "三档方案详见下方切换浏览。",
    recommended: plans.some((p) => p.key === recommended) ? recommended : plans[0].key,
    reason: reason || "综合预算与行程节奏给出推荐。",
    plans,
    poi_id: poi.id,
    travel_date: opts.travelDate,
    days: opts.days,
    budget: opts.budget,
  };
}

/** 生成三方案对比（百炼运行时；未配置抛错由路由处理） */
export async function generateGuidePlans(
  poi: PoiRow,
  opts: { travelDate: string; days: number; budget: number | null; tags?: string[] },
): Promise<GuidePlansResult> {
  const prompt = buildPlansPrompt(poi, opts);
  const raw = await chatText({
    messages: [
      { role: "system", content: PLANS_SYSTEM },
      { role: "user", content: prompt },
    ],
    maxTokens: 8000,
    timeoutMs: 150_000,
  });
  const result = parsePlansResult(raw, poi, opts);
  if (!result) throw new FlyaiRemoteError("AI 未返回有效的三方案内容，请重试", -32000);
  return result;
}
