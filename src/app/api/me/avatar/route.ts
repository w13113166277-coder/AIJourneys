/**
 * POST /api/me/avatar — 上传/更换头像（multipart/form-data，字段名 file）
 * 校验图片类型与大小（≤5MB），上传对象存储后更新 users.avatar_url/avatar_key
 */
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { uploadAvatar } from "@/server/avatar-service";
import { updateUserAvatar } from "@/server/users-repo";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录", code: "AUTH_REQUIRED" }, { status: 401 });

  let file: File | null = null;
  try {
    const form = await request.formData();
    const f = form.get("file");
    if (f instanceof File) file = f;
  } catch {
    return NextResponse.json({ error: "请求格式错误", code: "BAD_FORM" }, { status: 400 });
  }
  if (!file || file.size === 0) {
    return NextResponse.json({ error: "请选择图片文件", code: "FILE_REQUIRED" }, { status: 400 });
  }

  try {
    const { key, url } = await uploadAvatar(user.id, file);
    const updated = await updateUserAvatar(user.id, key, url);
    return NextResponse.json({ user: updated, avatar_url: url });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "上传失败";
    const status = msg.includes("仅支持") || msg.includes("不能超过") ? 400 : 500;
    return NextResponse.json({ error: msg, code: "UPLOAD_FAILED" }, { status });
  }
}
