import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getTripRow } from "@/server/trips-repo";
import { deleteChatMessage, isChatMember } from "@/server/chat-repo";

interface Params {
  params: Promise<{ id: string; messageId: string }>;
}

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * DELETE /api/trips/:id/chat/messages/:messageId — 删除群聊消息
 * 消息发送者本人可删；旅行发起人（群管理员）可删群内任意消息
 */
export async function DELETE(_request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });

  const { id, messageId } = await params;
  const tripId = parseId(id);
  const msgId = parseId(messageId);
  if (!tripId || !msgId) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  const trip = await getTripRow(tripId);
  if (!trip) return NextResponse.json({ error: "旅行计划不存在", code: "TRIP_NOT_FOUND" }, { status: 404 });

  if (!(await isChatMember(tripId, user.id))) {
    return NextResponse.json({ error: "仅旅行参与者可管理群聊消息", code: "NOT_PARTICIPANT" }, { status: 403 });
  }

  const result = await deleteChatMessage(tripId, msgId, user.id);
  if (result === "not_found") {
    return NextResponse.json({ error: "消息不存在或已删除", code: "MSG_NOT_FOUND" }, { status: 404 });
  }
  if (result === "forbidden") {
    return NextResponse.json({ error: "只能删除自己的消息（发起人可删除任意消息）", code: "FORBIDDEN" }, { status: 403 });
  }
  return NextResponse.json({ ok: true });
}
