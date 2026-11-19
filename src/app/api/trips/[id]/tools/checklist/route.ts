import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addChecklistItem,
  deleteChecklistItem,
  ensureChecklistTemplate,
  listChecklist,
  toggleChecklistItem,
} from "@/server/trip-tools-repo";
import { requireTripParticipant } from "../_shared";

export const dynamic = "force-dynamic";

/** GET /api/trips/:id/tools/checklist 物品清单（首次进入自动初始化常用模板，共享勾选状态） */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }
  const auth = await requireTripParticipant(tripId);
  if (!auth.ok) return auth.response;

  // 首次进入：清单为空时自动写入模板（幂等）
  const items = await ensureChecklistTemplate(tripId, auth.userId);
  const done = items.filter((i) => i.checked).length;
  return NextResponse.json({ items, total: items.length, done });
}

const addSchema = z.object({
  name: z.string().trim().min(1, "填写物品名称").max(64, "名称最多 64 字"),
  category: z.string().trim().max(32).optional(),
});

/** POST 添加自定义物品（仅参与者） */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }
  const auth = await requireTripParticipant(tripId);
  if (!auth.ok) return auth.response;

  const parsed = addSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数不合法" }, { status: 400 });
  }
  const item = await addChecklistItem(tripId, parsed.data.name, auth.userId, parsed.data.category || "自定义");
  if (!item) return NextResponse.json({ error: "添加失败" }, { status: 500 });
  const items = await listChecklist(tripId);
  return NextResponse.json({
    item,
    items,
    total: items.length,
    done: items.filter((i) => i.checked).length,
  });
}

const patchSchema = z.object({
  item_id: z.coerce.number().int().positive(),
  checked: z.boolean(),
});

/** PATCH 勾选/取消勾选（共享清单，所有参与者看到同一状态） */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }
  const auth = await requireTripParticipant(tripId);
  if (!auth.ok) return auth.response;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数不合法" }, { status: 400 });
  }
  const ok = await toggleChecklistItem(tripId, parsed.data.item_id, parsed.data.checked);
  if (!ok) return NextResponse.json({ error: "更新失败" }, { status: 500 });
  const items = await listChecklist(tripId);
  return NextResponse.json({ success: true, items, total: items.length, done: items.filter((i) => i.checked).length });
}

/** DELETE ?item_id=xx 删除物品（仅自定义项可删；模板项只能取消勾选） */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }
  const auth = await requireTripParticipant(tripId);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const itemId = Number(url.searchParams.get("item_id"));
  if (!Number.isInteger(itemId) || itemId <= 0) {
    return NextResponse.json({ error: "缺少 item_id" }, { status: 400 });
  }
  const items = await listChecklist(tripId);
  const target = items.find((i) => i.id === itemId);
  if (!target) return NextResponse.json({ error: "物品不存在" }, { status: 404 });
  if (target.source === "template") {
    return NextResponse.json({ error: "模板物品不可删除，可取消勾选" }, { status: 400 });
  }
  const ok = await deleteChecklistItem(tripId, itemId);
  if (!ok) return NextResponse.json({ error: "删除失败" }, { status: 500 });
  const rest = await listChecklist(tripId);
  return NextResponse.json({ success: true, items: rest, total: rest.length, done: rest.filter((i) => i.checked).length });
}
