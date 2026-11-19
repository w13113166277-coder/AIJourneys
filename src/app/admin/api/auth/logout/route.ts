import { NextResponse } from "next/server";
import { logoutAdmin } from "@/server/admin-auth";

export const runtime = "nodejs";

export async function POST(): Promise<NextResponse> {
  await logoutAdmin();
  return NextResponse.json({ ok: true });
}
