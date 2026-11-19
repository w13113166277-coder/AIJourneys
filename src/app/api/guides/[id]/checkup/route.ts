import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getGuide } from "@/server/guides-repo";
import { chatText, isBailianConfigured } from "@/server/bailian-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

interface Params {
  params: Promise<{ id: string }>;
}

const CHECKUP_PROMPT = [
  "你是严格的旅行攻略质检员。请体检给定的旅行攻略，检查：",
  "1) 行程时间冲突或不合理（跨城交通耗时、景点闭馆日、红眼安排）；2) 预算超支或费用预估缺漏；",
  "3) 预约/门票/证件等遗漏风险；4) 季节与天气适配（出发日期对应季节）；5) 内容完整性（住宿/交通/餐饮是否覆盖）。",
  '只输出 JSON（不要 markdown 代码块）：{"score":0-100整数,"summary":"一句话总评(≤40字)","issues":[{"level":"high|medium|low","text":"问题描述(≤50字)"}],"suggestions":["改进建议(≤40字)"]}。',
  "issues 最多 5 条、suggestions 最多 4 条；没有问题的维度不要硬凑；攻略质量很好时 score 给 85 以上。",
].join("");

export interface GuideCheckupResult {
  score: number;
  summary: string;
  issues: Array<{ level: "high" | "medium" | "low"; text: string }>;
  suggestions: string[];
}

/** POST /api/guides/:id/checkup — AI 攻略体检（需登录；输出健康分/问题/建议，不落库） */
export async function POST(_request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });

  const { id } = await params;
  const guideId = Number(id);
  if (!Number.isInteger(guideId) || guideId <= 0) {
    return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });
  }

  const guide = await getGuide(guideId, user.id);
  if (!guide) return NextResponse.json({ error: "攻略不存在", code: "GUIDE_NOT_FOUND" }, { status: 404 });

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const context = [
    `攻略标题：${guide.title}`,
    guide.travel_date ? `出发日期：${guide.travel_date}` : "",
    `行程天数：${guide.days} 天`,
    guide.budget != null ? `人均预算：${guide.budget} 元` : "",
    `攻略正文：\n${guide.content.slice(0, 6000)}`,
  ]
    .filter(Boolean)
    .join("\n");

  let raw: string;
  try {
    raw = await chatText({
      messages: [
        { role: "system", content: CHECKUP_PROMPT },
        { role: "user", content: context },
      ],
      maxTokens: 900,
      timeoutMs: 60_000,
    });
  } catch (err) {
    console.error("[guides/checkup] 百炼失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "AI 体检失败，请稍后重试" }, { status: 502 });
  }

  const jsonText = raw.replace(/```(?:json)?/g, "").trim();
  const start = jsonText.indexOf("{");
  const end = jsonText.lastIndexOf("}");
  if (start < 0 || end <= start) {
    return NextResponse.json({ error: "AI 未返回有效体检结果，请重试" }, { status: 502 });
  }
  let parsed: Partial<GuideCheckupResult>;
  try {
    parsed = JSON.parse(jsonText.slice(start, end + 1)) as Partial<GuideCheckupResult>;
  } catch {
    return NextResponse.json({ error: "AI 体检结果解析失败，请重试" }, { status: 502 });
  }

  const score = typeof parsed.score === "number" ? Math.max(0, Math.min(100, Math.round(parsed.score))) : 60;
  const result: GuideCheckupResult = {
    score,
    summary: typeof parsed.summary === "string" ? parsed.summary.slice(0, 60) : "体检完成",
    issues: Array.isArray(parsed.issues)
      ? parsed.issues
          .filter((it) => it && typeof it.text === "string")
          .slice(0, 5)
          .map((it) => ({
            level: it.level === "high" || it.level === "medium" ? it.level : "low",
            text: it.text.slice(0, 80),
          }))
      : [],
    suggestions: Array.isArray(parsed.suggestions)
      ? parsed.suggestions.filter((s): s is string => typeof s === "string").slice(0, 4).map((s) => s.slice(0, 60))
      : [],
  };
  return NextResponse.json(result);
}