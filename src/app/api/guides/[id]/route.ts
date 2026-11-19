import { NextResponse } from "next/server";
import { getGuide } from "@/server/guides-repo";
import { getCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

/** GET /api/guides/:id 攻略详情（公开；私密攻略仅作者可见；登录时附带 liked） */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const guideId = Number(id);
  if (!Number.isInteger(guideId) || guideId <= 0) {
    return NextResponse.json({ error: "参数不合法" }, { status: 400 });
  }
  const user = await getCurrentUser();
  const guide = await getGuide(guideId, user?.id ?? null);
  if (!guide) {
    return NextResponse.json({ error: "攻略不存在" }, { status: 404 });
  }
  return NextResponse.json({ guide });
}
