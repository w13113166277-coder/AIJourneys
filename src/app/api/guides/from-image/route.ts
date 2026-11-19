import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { isBailianConfigured, visionText } from "@/server/bailian-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({
  /** 客户端压缩后的图片 dataUrl（jpeg/png/webp，≤2MB base64） */
  image: z
    .string()
    .regex(/^data:image\/(jpeg|png|webp);base64,/, "仅支持 JPEG/PNG/WebP 图片")
    .max(2_800_000, "图片过大，请压缩后重试"),
  /** 当前游玩点名称，帮助模型对齐目的地 */
  poi_name: z.string().trim().max(128).optional(),
});

const VISION_SYSTEM = [
  "你是行程识别助手。用户上传一张与旅行相关的截图（攻略帖子、行程单、笔记、聊天记录等），",
  "请提取其中的行程信息，严格只输出一个 JSON 对象，不要输出任何解释或 markdown 代码块。",
].join("");

const VISION_PROMPT = [
  "识别图片中的旅行行程，输出 JSON：",
  '{"is_trip":true或false,"title":"攻略标题(≤30字)","days":天数整数,',
  '"dailyPlan":"每日行程，按 第1天/第2天 分行，含上午下午晚上与景点美食(≤1500字)",',
  '"transport":"交通方式与建议(≤300字，没有则空字符串)",',
  '"accommodation":"住宿区域与建议(≤300字，没有则空字符串)",',
  '"tips":"注意事项与实用贴士(≤300字，没有则空字符串)",',
  '"reason":"行程亮点或推荐理由(≤200字，没有则空字符串)"}。',
  "只提取图片中真实出现的信息，不要编造图片里没有的景点；模糊不清的内容宁可省略。",
  "如果图片与旅行行程无关（如纯风景照、自拍、无关界面），输出 {\"is_trip\":false}。",
].join("");

export interface ImageTripTemplate {
  title: string;
  days: number;
  dailyPlan: string;
  transport: string;
  accommodation: string;
  tips: string;
  reason: string;
}

/** POST /api/guides/from-image — 截图变行程：qwen-vl 识别截图 → 结构化攻略模板（需登录） */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "登录后才能使用截图识别", code: "AUTH_REQUIRED" }, { status: 401 });
  }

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

  const prompt = body.poi_name
    ? `${VISION_PROMPT}\n补充背景：用户正在规划「${body.poi_name}」的行程，若图片涉及该目的地请以其为标题主题。`
    : VISION_PROMPT;

  let raw: string;
  try {
    raw = await visionText({
      imageDataUrl: body.image,
      system: VISION_SYSTEM,
      prompt,
      maxTokens: 2000,
      timeoutMs: 90_000,
    });
  } catch (err) {
    console.error("[guides/from-image] 百炼视觉识别失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "图片识别失败，请稍后重试或换一张更清晰的截图" }, { status: 502 });
  }

  // 稳健解析：剥代码块围栏 → 截取首个 { 到末个 } → JSON.parse
  let obj: Record<string, unknown>;
  try {
    const cleaned = raw.replace(/```(?:json)?/gi, "").trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("no json object");
    obj = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    console.error("[guides/from-image] 模型输出无法解析:", raw.slice(0, 200));
    return NextResponse.json({ error: "识别结果解析失败，请换一张更清晰的行程截图" }, { status: 502 });
  }

  if (obj.is_trip !== true) {
    return NextResponse.json(
      { error: "图片中未识别到行程信息，请上传包含旅行攻略/行程单的截图", code: "NOT_TRIP_IMAGE" },
      { status: 400 },
    );
  }

  const str = (v: unknown, max: number): string =>
    typeof v === "string" ? v.trim().slice(0, max) : "";
  const daysRaw = typeof obj.days === "number" ? obj.days : Number(obj.days);
  const days = Number.isFinite(daysRaw) ? Math.min(10, Math.max(1, Math.round(daysRaw))) : 1;

  const template: ImageTripTemplate = {
    title: str(obj.title, 30),
    days,
    dailyPlan: str(obj.dailyPlan, 4000),
    transport: str(obj.transport, 600),
    accommodation: str(obj.accommodation, 600),
    tips: str(obj.tips, 600),
    reason: str(obj.reason, 400),
  };
  if (!template.dailyPlan) {
    return NextResponse.json(
      { error: "未能从图片中提取出每日行程，请换一张包含具体安排的截图", code: "NOT_TRIP_IMAGE" },
      { status: 400 },
    );
  }

  return NextResponse.json({ template });
}