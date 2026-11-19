import { NextResponse } from "next/server";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { getTripRow } from "@/server/trips-repo";
import { chatText, isBailianConfigured } from "@/server/bailian-service";
import { addChecklistItem, listChecklist } from "@/server/trip-tools-repo";
import { requireTripParticipant } from "../../_shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

interface Params {
  params: Promise<{ id: string }>;
}

function parseTripId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

const CATEGORIES = ["证件财物", "电子设备", "衣物", "药品", "其他"];

const CHECKLIST_PROMPT = [
  "你是旅行打包清单助手。根据旅行信息生成个性化物品清单。",
  '只输出 JSON 数组（不要 markdown 代码块），每项 {"name":"物品名(≤12字)","category":"分类"}。',
  `分类只能是：${CATEGORIES.join("/")}。`,
  "生成 8-14 项：结合目的地气候与季节、天数、活动类型给出针对性物品（如海边防晒、山区防滑鞋、带娃用品），不要泛泛的通用项。",
].join("");

/** POST /api/trips/:id/tools/checklist/ai — AI 按目的地/季节/天数生成个性化物品清单（仅参与者） */
export async function POST(_request: Request, { params }: Params) {
  const { id } = await params;
  const tripId = parseTripId(id);
  if (!tripId) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  const auth = await requireTripParticipant(tripId);
  if (!auth.ok) return auth.response;

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 功能暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const trip = await getTripRow(tripId);
  if (!trip) return NextResponse.json({ error: "旅行不存在" }, { status: 404 });

  const client = getSupabaseClient();
  const { data: poi } = await client
    .from("pois")
    .select("name, city, description")
    .eq("id", trip.poi_id)
    .maybeSingle();
  const p = poi as { name: string; city: string | null; description: string | null } | null;
  const month = new Date(trip.depart_date).getMonth() + 1;
  const season = month >= 3 && month <= 5 ? "春季" : month >= 6 && month <= 8 ? "夏季" : month >= 9 && month <= 11 ? "秋季" : "冬季";
  const context = [
    `目的地：${p?.name ?? "未知"}（${p?.city ?? ""}）`,
    `出发日期：${trip.depart_date}（${season}）`,
    p?.description ? `目的地简介：${p.description.slice(0, 200)}` : "",
    trip.note ? `旅行备注：${trip.note.slice(0, 100)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  let raw: string;
  try {
    raw = await chatText({
      messages: [
        { role: "system", content: CHECKLIST_PROMPT },
        { role: "user", content: context },
      ],
      maxTokens: 800,
      timeoutMs: 60_000,
    });
  } catch (err) {
    console.error("[checklist/ai] 百炼失败:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "AI 清单生成失败，请稍后重试" }, { status: 502 });
  }

  // 解析 JSON 数组（容忍模型包裹代码块/前后杂讯）
  const jsonText = raw.replace(/```(?:json)?/g, "").trim();
  const start = jsonText.indexOf("[");
  const end = jsonText.lastIndexOf("]");
  let parsed: Array<{ name?: unknown; category?: unknown }> = [];
  if (start >= 0 && end > start) {
    try {
      parsed = JSON.parse(jsonText.slice(start, end + 1)) as Array<{ name?: unknown; category?: unknown }>;
    } catch {
      parsed = [];
    }
  }
  const items = parsed
    .filter((it) => typeof it.name === "string" && it.name.trim().length > 0)
    .slice(0, 16)
    .map((it) => ({
      name: (it.name as string).trim().slice(0, 24),
      category: CATEGORIES.includes(it.category as string) ? (it.category as string) : "其他",
    }));
  if (items.length === 0) {
    return NextResponse.json({ error: "AI 未返回有效清单，请重试" }, { status: 502 });
  }

  // 与现有清单去重后写入（source=custom，可删除）
  const existing = await listChecklist(tripId);
  const existNames = new Set(existing.map((e) => e.name));
  let added = 0;
  for (const it of items) {
    if (existNames.has(it.name)) continue;
    existNames.add(it.name);
    const row = await addChecklistItem(tripId, it.name, auth.userId, it.category);
    if (row) added += 1;
  }

  const all = await listChecklist(tripId);
  return NextResponse.json({
    items: all,
    total: all.length,
    done: all.filter((i) => i.checked).length,
    added,
  });
}