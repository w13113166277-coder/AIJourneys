import { NextResponse } from "next/server";
import { z } from "zod";
import { getPoiRow } from "@/server/pois-repo";
import { chatText, isBailianConfigured } from "@/server/bailian-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

const bodySchema = z.object({
  poi_ids: z.array(z.number().int().positive()).min(2, "至少选 2 个候选").max(4, "最多选 4 个候选"),
  days: z.number().int().min(1).max(10).optional(),
  budget: z.number().int().min(0).max(1_000_000).nullish(),
  preference: z.string().trim().max(200, "偏好描述最多 200 字").optional(),
});

const DECIDE_PROMPT = [
  "你是旅行决策顾问。用户在几个候选目的地之间纠结，请对比后给出明确推荐。",
  "用简体中文 Markdown 输出：1) 开头直接给出「🏆 推荐：XXX」与一句话理由；",
  "2) 每个候选一小段点评（亮点/短板/适合谁，结合门票与游玩时长）；3) 结尾给出决策建议（什么情况选哪个）。",
  "总长不超过 500 字，观点明确不和稀泥；实时价格注明仅供参考；不要编造候选之外的目的地。",
].join("");

/** POST /api/pois/decide — 去哪玩决策助手（对比 2-4 个候选游玩点，百炼给出推荐） */
export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数不合法" }, { status: 400 });
  }
  const body = parsed.data;

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const pois = await Promise.all(body.poi_ids.map((id) => getPoiRow(id)));
  const valid = pois.filter((p): p is NonNullable<typeof p> => p != null);
  if (valid.length < 2) {
    return NextResponse.json({ error: "候选游玩点不存在" }, { status: 404 });
  }

  const lines = valid.map((p, i) => {
    const parts = [`${i + 1}. ${p.name}（${p.city}${p.address ? `，${p.address}` : ""}）`];
    if (p.category) parts.push(`类型：${p.category}`);
    if (p.price_text) parts.push(`价格：${p.price_text}`);
    else if (p.free) parts.push("价格：免费");
    if (p.description) parts.push(`简介：${p.description.slice(0, 200)}`);
    return parts.join("；");
  });
  const constraints = [
    body.days ? `可用时间：${body.days} 天` : "",
    body.budget != null && body.budget > 0 ? `人均预算：${body.budget} 元` : "",
    body.preference ? `出行偏好：${body.preference}` : "",
  ]
    .filter(Boolean)
    .join("；");

  let markdown: string;
  try {
    markdown = await chatText({
      messages: [
        { role: "system", content: DECIDE_PROMPT },
        { role: "user", content: `【候选目的地】\n${lines.join("\n")}${constraints ? `\n\n【出行条件】${constraints}` : ""}` },
      ],
      maxTokens: 900,
      timeoutMs: 60_000,
    });
  } catch (err) {
    console.error("[pois/decide] 百炼失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "AI 对比失败，请稍后重试" }, { status: 502 });
  }

  return NextResponse.json({ markdown: markdown.trim() });
}