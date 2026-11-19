import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth";
import { addComment, getTripRow, isParticipant, listComments } from "@/server/trips-repo";

export const dynamic = "force-dynamic";

async function authParticipant(tripId: number) {
  const user = await getCurrentUser();
  if (!user) return { error: NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 }) };
  const trip = await getTripRow(tripId);
  if (!trip) return { error: NextResponse.json({ error: "旅行不存在" }, { status: 404 }) };
  const ok = await isParticipant(tripId, user.id);
  if (!ok) {
    return {
      error: NextResponse.json(
        { error: "只有该旅行的参与者才能查看留言板", code: "NOT_PARTICIPANT" },
        { status: 403 },
      ),
    };
  }
  return { user };
}

/** GET /api/trips/:id/comments 留言列表（仅参与者） */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }
  const auth = await authParticipant(tripId);
  if (auth.error) return auth.error;
  const comments = await listComments(tripId);
  return NextResponse.json({ comments });
}

const postSchema = z.object({
  content: z.string().trim().min(1, "说点什么吧").max(500, "最多 500 字"),
});

/** POST /api/trips/:id/comments 发表留言（仅参与者） */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tripId = Number(id);
  if (!Number.isInteger(tripId) || tripId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }
  const auth = await authParticipant(tripId);
  if (auth.error) return auth.error;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }
  const parsed = postSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "参数不合法" },
      { status: 400 },
    );
  }
  const comment = await addComment(tripId, auth.user!.id, parsed.data.content);
  return NextResponse.json({ comment }, { status: 201 });
}
