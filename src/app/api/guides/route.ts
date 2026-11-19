import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { getPoiRow } from "@/server/pois-repo";
import { createGuide } from "@/server/guides-repo";
import { buildCustomGuideMarkdown } from "@/server/guides-service";

export const dynamic = "force-dynamic";

const customTemplateSchema = z.object({
  dailyPlan: z.string().trim().min(1, "请填写每日行程安排").max(20_000),
  transport: z.string().trim().max(2_000).optional(),
  accommodation: z.string().trim().max(2_000).optional(),
  tips: z.string().trim().max(2_000).optional(),
  reason: z.string().trim().max(2_000).optional(),
});

const bodySchema = z.object({
  poi_id: z.number().int().positive(),
  /** 可选：未传时按「游玩点 + 天数 + 来源」自动生成 */
  title: z.string().trim().min(1, "标题不能为空").max(128).optional(),
  source: z.enum(["ai", "custom"]).default("ai"),
  /** source=ai 时必填（AI 生成的 markdown 原文）；source=custom 时由 template 拼装 */
  content: z.string().trim().min(1, "内容不能为空").max(50_000).optional(),
  template: customTemplateSchema.optional(),
  travel_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  days: z.number().int().min(1).max(10),
  budget: z.number().int().min(0).max(1_000_000).nullish(),
  /** 是否公开到攻略广场（默认公开） */
  is_public: z.boolean().default(true),
});

/** POST /api/guides 保存攻略（需登录） */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "登录后才能保存攻略", code: "AUTH_REQUIRED" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "参数不合法", fields: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  const body = parsed.data;

  const poi = await getPoiRow(body.poi_id);
  if (!poi) {
    return NextResponse.json({ error: "游玩点不存在" }, { status: 404 });
  }

  // 自定义攻略：由模板字段拼装统一 markdown
  let content = body.content ?? "";
  if (body.source === "custom") {
    if (!body.template) {
      return NextResponse.json(
        { error: "自定义攻略需要按模板填写内容", code: "TEMPLATE_REQUIRED" },
        { status: 400 },
      );
    }
    content = buildCustomGuideMarkdown(poi.name, {
      travelDate: body.travel_date ?? null,
      days: body.days,
      budget: body.budget ?? null,
      template: body.template,
    });
  } else if (!content) {
    return NextResponse.json(
      { error: "内容不能为空", code: "CONTENT_REQUIRED" },
      { status: 400 },
    );
  }

  try {
    const guide = await createGuide(user.id, {
      poiId: body.poi_id,
      title: body.title ?? `${poi.name} ${body.days} 日${body.source === "custom" ? "自定义" : ""}攻略`,
      content,
      source: body.source,
      travelDate: body.travel_date ?? null,
      days: body.days,
      budget: body.budget ?? null,
      isPublic: body.is_public,
    });
    return NextResponse.json({ guide }, { status: 201 });
  } catch (err) {
    console.error("[api/guides]", err);
    return NextResponse.json({ error: "保存攻略失败，请稍后重试" }, { status: 500 });
  }
}
