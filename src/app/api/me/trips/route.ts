import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { listMyTrips } from "@/server/trips-repo";
import { sendDueTripReminders } from "@/server/trip-tools-repo";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 进程级节流：惰性出发提醒扫描每天最多跑 1 次（无云端 cron 时的兜底） */
let lastReminderSweep = 0;

/** GET /api/me/trips 我的行程（需登录；可选 from/to=YYYY-MM-DD 按出发日期筛选，月份用 from=当月1日&to=次月-1日） */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  // 惰性触发「明天出发」提醒（best-effort，每天最多一次，不阻塞响应）
  const now = Date.now();
  if (now - lastReminderSweep > 20 * 60 * 60 * 1000) {
    lastReminderSweep = now;
    sendDueTripReminders().catch((err) => console.error("[trip-reminder] sweep failed:", err));
  }
  const sp = request.nextUrl.searchParams;
  const from = sp.get("from");
  const to = sp.get("to");
  if ((from && !DATE_RE.test(from)) || (to && !DATE_RE.test(to))) {
    return NextResponse.json({ error: "日期格式应为 YYYY-MM-DD", code: "BAD_DATE" }, { status: 400 });
  }
  const trips = await listMyTrips(user.id, from ?? undefined, to ?? undefined);
  return NextResponse.json({ trips });
}
