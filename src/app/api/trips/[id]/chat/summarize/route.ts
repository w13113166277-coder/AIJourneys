import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getTripRow } from "@/server/trips-repo";
import { isChatMember } from "@/server/chat-repo";
import { isBailianConfigured } from "@/server/bailian-service";
import { summarizeTripChat } from "@/server/chat-ai-service";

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

/** POST /api/trips/:id/chat/summarize — AI 总结群聊（仅参与者；总结以助手消息入库全员可见） */
export async function POST(_request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });

  const { id } = await params;
  const tripId = parseTripId(id);
  if (!tripId) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  const trip = await getTripRow(tripId);
  if (!trip) return NextResponse.json({ error: "旅行计划不存在", code: "TRIP_NOT_FOUND" }, { status: 404 });

  if (!(await isChatMember(tripId, user.id))) {
    return NextResponse.json({ error: "仅旅行参与者可总结群聊", code: "NOT_PARTICIPANT" }, { status: 403 });
  }

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 助手暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const message = await summarizeTripChat(tripId);
  return NextResponse.json({ message });
}