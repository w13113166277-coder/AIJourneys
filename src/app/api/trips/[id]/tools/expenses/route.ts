import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createExpense,
  deleteExpense,
  listParticipants,
} from "@/server/trip-tools-repo";
import { buildBill, requireTripParticipant } from "../_shared";

export const dynamic = "force-dynamic";

/** GET /api/trips/:id/tools/expenses 账单（费用列表 + 结算） */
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
  const bill = await buildBill(tripId);
  return NextResponse.json(bill);
}

const createSchema = z.object({
  title: z.string().trim().min(1, "填写费用名称").max(64, "名称最多 64 字"),
  amount: z.coerce.number().int("金额为整数元").positive("金额需大于 0").max(10_000_000),
  payer_id: z.coerce.number().int().positive(),
  split_type: z.enum(["all", "custom"]).default("all"),
  member_ids: z.array(z.coerce.number().int().positive()).optional(),
});

/** POST /api/trips/:id/tools/expenses 添加费用（仅参与者） */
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

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数不合法" }, { status: 400 });
  }
  const body = parsed.data;

  const participants = await listParticipants(tripId);
  const validUserIds = new Set(
    participants.filter((p) => p.user_id !== null).map((p) => p.user_id as number),
  );
  if (!validUserIds.has(body.payer_id)) {
    return NextResponse.json({ error: "付款人必须是旅行参与者", code: "PAYER_NOT_PARTICIPANT" }, { status: 400 });
  }
  const splitType: "all" | "custom" = body.split_type;
  let memberIds: number[] | undefined;
  if (splitType === "custom") {
    const rawIds = body.member_ids ?? [];
    const invalid = rawIds.filter((uid) => !validUserIds.has(uid));
    if (invalid.length > 0) {
      return NextResponse.json({ error: "分摊人必须是旅行参与者", code: "MEMBER_NOT_PARTICIPANT" }, { status: 400 });
    }
    memberIds = [...new Set(rawIds)];
    if (memberIds.length === 0) {
      return NextResponse.json({ error: "请至少选择一位分摊人", code: "NO_SPLIT_MEMBERS" }, { status: 400 });
    }
  }
  const payer = participants.find((p) => p.user_id === body.payer_id);
  const created = await createExpense({
    tripId,
    title: body.title,
    amount: body.amount,
    payerId: body.payer_id,
    payerName: payer?.name ?? `用户${body.payer_id}`,
    splitType,
    memberIds,
    creatorId: auth.userId,
  });
  if (!created) {
    return NextResponse.json({ error: "添加失败，请稍后重试" }, { status: 500 });
  }
  const bill = await buildBill(tripId);
  return NextResponse.json({ expense: created, ...bill });
}

const deleteSchema = z.object({ expense_id: z.coerce.number().int().positive() });

/** DELETE /api/trips/:id/tools/expenses?expense_id=xx 删除费用（仅参与者） */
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
  const parsed = deleteSchema.safeParse({ expense_id: url.searchParams.get("expense_id") });
  if (!parsed.success) {
    return NextResponse.json({ error: "缺少 expense_id" }, { status: 400 });
  }
  const ok = await deleteExpense(tripId, parsed.data.expense_id);
  if (!ok) return NextResponse.json({ error: "删除失败" }, { status: 500 });
  const bill = await buildBill(tripId);
  return NextResponse.json({ success: true, ...bill });
}
