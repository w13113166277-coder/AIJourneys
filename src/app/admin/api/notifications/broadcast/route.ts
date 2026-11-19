import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin, serverError } from "@/server/admin-api-utils";
import { broadcastNotificationAdmin } from "@/server/admin-repo";

export const runtime = "nodejs";

const schema = z.object({
  title: z.string().trim().min(2).max(64),
  body: z.string().trim().min(2).max(500),
  link: z.string().max(512).optional(),
});

/** POST /admin/api/notifications/broadcast 给全部启用用户广播系统通知 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => ({}))) as unknown;
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "标题 2-64 字，正文 2-500 字" }, { status: 400 });
    }
    const count = await broadcastNotificationAdmin({
      title: parsed.data.title,
      body: parsed.data.body,
      link: parsed.data.link || null,
    });
    return NextResponse.json({ ok: true, count });
  } catch (e) {
    return serverError(e, "广播通知");
  }
}
