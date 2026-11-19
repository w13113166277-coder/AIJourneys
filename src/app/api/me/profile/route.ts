/**
 * PATCH /api/me/profile — 修改个人资料（昵称/个性签名/性别/地区）
 * body: { nickname?, bio?, gender?, region? }（未传字段不变；bio/region 传空串清除）
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { updateUserProfile } from "@/server/users-repo";

export const runtime = "nodejs";

const GENDERS = new Set(["male", "female", "secret"]);

export async function PATCH(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });

  let body: { nickname?: unknown; bio?: unknown; gender?: unknown; region?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求格式错误", code: "BAD_JSON" }, { status: 400 });
  }

  if (body.nickname != null) {
    if (typeof body.nickname !== "string" || body.nickname.trim().length === 0 || body.nickname.trim().length > 24) {
      return NextResponse.json({ error: "昵称需为 1-24 个字符", code: "BAD_NICKNAME" }, { status: 400 });
    }
  }
  if (body.bio != null && typeof body.bio === "string" && body.bio.length > 140) {
    return NextResponse.json({ error: "个性签名最多 140 字", code: "BAD_BIO" }, { status: 400 });
  }
  if (body.gender != null && typeof body.gender === "string" && body.gender !== "" && !GENDERS.has(body.gender)) {
    return NextResponse.json({ error: "性别取值无效", code: "BAD_GENDER" }, { status: 400 });
  }
  if (body.region != null && typeof body.region === "string" && body.region.length > 32) {
    return NextResponse.json({ error: "地区最多 32 字", code: "BAD_REGION" }, { status: 400 });
  }

  const updated = await updateUserProfile(user.id, {
    nickname: typeof body.nickname === "string" ? body.nickname.trim() : undefined,
    bio: typeof body.bio === "string" ? body.bio : undefined,
    gender: typeof body.gender === "string" ? body.gender : undefined,
    region: typeof body.region === "string" ? body.region : undefined,
  });
  return NextResponse.json({ user: updated });
}
