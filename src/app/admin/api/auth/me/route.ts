import { NextResponse } from "next/server";
import { getAdminSession } from "@/server/admin-auth";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ admin: null }, { status: 401 });
  return NextResponse.json({ admin: { username: session.username } });
}
