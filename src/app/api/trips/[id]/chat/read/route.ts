import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getTripRow } from "@/server/trips-repo";
import { isChatMember, markChatRead } from "@/server/chat-repo";

interface Params {
  params: Promise<{ id: string }>;
}

/** POST /api/trips/:id/chat/read — 标记群聊已读（仅参与者） */
export async function POST(_request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });

  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });
  }

  const trip = await getTripRow(tripId);
  if (!trip) return NextResponse.json({ error: "旅行计划不存在", code: "TRIP_NOT_FOUND" }, { status: 404 });

  if (!(await isChatMember(tripId, user.id))) {
    return NextResponse.json({ error: "仅旅行参与者可操作", code: "NOT_PARTICIPANT" }, { status: 403 });
  }

  await markChatRead(tripId, user.id);
  return NextResponse.json({ ok: true, unread_count: 0 });
}
