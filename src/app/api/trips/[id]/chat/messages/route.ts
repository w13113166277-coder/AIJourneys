import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { getTripRow } from "@/server/trips-repo";
import { getUnreadCount, isChatMember, listChatMembers, listChatMessages, postChatMessage } from "@/server/chat-repo";

interface Params {
  params: Promise<{ id: string }>;
}

function parseTripId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** GET /api/trips/:id/chat/messages?before_id=&after_id=&limit= — 群聊消息时间线（仅参与者） */
export async function GET(request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });

  const { id } = await params;
  const tripId = parseTripId(id);
  if (!tripId) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  const trip = await getTripRow(tripId);
  if (!trip) return NextResponse.json({ error: "旅行计划不存在", code: "TRIP_NOT_FOUND" }, { status: 404 });

  if (!(await isChatMember(tripId, user.id))) {
    return NextResponse.json({ error: "仅旅行参与者可查看群聊", code: "NOT_PARTICIPANT" }, { status: 403 });
  }

  const url = new URL(request.url);
  const beforeId = url.searchParams.get("before_id");
  const afterId = url.searchParams.get("after_id");
  const limitRaw = url.searchParams.get("limit");

  const requestedLimit = limitRaw ? Number(limitRaw) : undefined;
  const effectiveLimit = Math.min(Math.max(requestedLimit ?? 30, 1), 99);
  const messages = await listChatMessages(tripId, {
    beforeId: beforeId ? Number(beforeId) : undefined,
    afterId: afterId ? Number(afterId) : undefined,
    limit: effectiveLimit + 1,
  });
  const hasMore = messages.length > effectiveLimit;
  const page = hasMore ? messages.slice(0, effectiveLimit) : messages;
  const members = await listChatMembers(tripId);
  const unread = await getUnreadCount(tripId, user.id);

  return NextResponse.json({
    messages: page,
    members,
    unread_count: unread,
    has_more: hasMore,
    trip: {
      id: trip.id,
      creator_id: trip.creator_id ?? null,
      creator_name: trip.creator_name ?? null,
      depart_date: trip.depart_date,
      gather_place_name: trip.gather_place_name ?? null,
      gather_lat: trip.gather_lat != null ? Number(trip.gather_lat) : null,
      gather_lng: trip.gather_lng != null ? Number(trip.gather_lng) : null,
      gather_at: trip.gather_at ?? null,
      status: trip.status,
    },
  });
}

const postSchema = z.object({
  content: z.string().trim().min(1, "消息不能为空").max(500, "消息最多 500 字"),
});

/** POST /api/trips/:id/chat/messages — 发送群聊消息（仅参与者） */
export async function POST(request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });

  const { id } = await params;
  const tripId = parseTripId(id);
  if (!tripId) return NextResponse.json({ error: "参数错误", code: "BAD_ID" }, { status: 400 });

  const trip = await getTripRow(tripId);
  if (!trip) return NextResponse.json({ error: "旅行计划不存在", code: "TRIP_NOT_FOUND" }, { status: 404 });

  if (!(await isChatMember(tripId, user.id))) {
    return NextResponse.json({ error: "仅旅行参与者可发言", code: "NOT_PARTICIPANT" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数错误" }, { status: 400 });
  }

  const message = await postChatMessage(tripId, user.id, parsed.data.content);
  return NextResponse.json({ message });
}
