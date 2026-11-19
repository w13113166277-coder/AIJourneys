import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getTripRow } from "@/server/trips-repo";
import {
  getParticipant,
  listParticipants,
  listExpenses,
  settleExpenses,
  type AaSettlement,
} from "@/server/trip-tools-repo";

export const dynamic = "force-dynamic";

/** 校验：登录 + 旅行存在 + 是参与者。返回统一错误响应或上下文 */
export async function requireTripParticipant(tripId: number): Promise<
  | { ok: true; userId: number }
  | { ok: false; response: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, response: NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 }) };
  }
  const trip = await getTripRow(tripId);
  if (!trip) {
    return { ok: false, response: NextResponse.json({ error: "旅行不存在" }, { status: 404 }) };
  }
  const participant = await getParticipant(tripId, user.id);
  if (!participant) {
    return {
      ok: false,
      response: NextResponse.json({ error: "只有该旅行的参与者才能操作", code: "NOT_PARTICIPANT" }, { status: 403 }),
    };
  }
  return { ok: true, userId: user.id };
}

/** 组装账单（费用 + 参与者 + 结算） */
export async function buildBill(tripId: number): Promise<{
  expenses: Awaited<ReturnType<typeof listExpenses>>;
  participants: { user_id: number; name: string }[];
  settlement: AaSettlement;
}> {
  const [expenses, participants] = await Promise.all([listExpenses(tripId), listParticipants(tripId)]);
  return {
    expenses,
    participants: participants
      .filter((p) => p.user_id !== null)
      .map((p) => ({ user_id: p.user_id as number, name: p.name })),
    settlement: settleExpenses(expenses, participants),
  };
}
