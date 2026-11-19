import { NextResponse } from "next/server";
import { sendDueTripReminders } from "@/server/trip-tools-repo";

export const dynamic = "force-dynamic";

/**
 * GET /api/cron/trip-reminders
 * 扫描「明天出发且未提醒」的旅行并发送站内通知。
 * - 配置了 CRON_SECRET 时必须带 ?secret= 或 x-cron-secret 匹配；
 * - 未配置时允许内部/本地调用（提醒本身幂等：reminder_sent 标记）。
 * 另：用户端拉取我的行程/通知时也会 fire-and-forget 调本逻辑做惰性兜底。
 */
export async function GET(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const url = new URL(request.url);
    const provided = request.headers.get("x-cron-secret") ?? url.searchParams.get("secret");
    if (provided !== secret) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }
  const count = await sendDueTripReminders();
  return NextResponse.json({ ok: true, sent: count });
}
