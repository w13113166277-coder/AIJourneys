import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { getTripRow } from "@/server/trips-repo";
import { isChatMember } from "@/server/chat-repo";
import { isBailianConfigured } from "@/server/bailian-service";
import { answerTripQuestion } from "@/server/chat-ai-service";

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

const askSchema = z.object({
  content: z.string().trim().min(1, "问题不能为空").max(500, "问题最多 500 字"),
});

/** POST /api/trips/:id/chat/ask-ai — 向群聊 AI 旅行助手提问（仅参与者；提问与回复均入库） */
export async function POST(request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });

  const { id } = await params;
  const tripId = parseTripId(id);
  if (!tripId) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  const trip = await getTripRow(tripId);
  if (!trip) return NextResponse.json({ error: "旅行计划不存在", code: "TRIP_NOT_FOUND" }, { status: 404 });

  if (!(await isChatMember(tripId, user.id))) {
    return NextResponse.json({ error: "仅旅行参与者可向 AI 助手提问", code: "NOT_PARTICIPANT" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }
  const parsed = askSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数错误" }, { status: 400 });
  }

  if (!(await isBailianConfigured())) {
    return NextResponse.json(
      { error: "AI 助手暂未开放：管理员尚未配置百炼 API Key", code: "AI_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const result = await answerTripQuestion(tripId, parsed.data.content, { id: user.id, nickname: user.nickname });
  return NextResponse.json(result);
}