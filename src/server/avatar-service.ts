/**
 * 头像对象存储服务（server-only）
 * - 上传到 avatars/<userId>-<uuid>.<ext>
 * - users.avatar_url 存签名 URL（30 天），avatar_key 存对象 key；
 *   /api/auth/me 滑动续期时若 avatar_key 存在则刷新签名 URL，保证长期有效
 */
import "server-only";
import { S3Storage } from "coze-coding-dev-sdk";

export const AVATAR_URL_TTL_SECONDS = 30 * 24 * 3600; // 30 天

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export async function uploadAvatar(userId: number, file: File): Promise<{ key: string; url: string }> {
  const ext = EXT_BY_MIME[file.type];
  if (!ext) throw new Error("仅支持 jpg/png/webp/gif 图片");
  if (file.size > 5 * 1024 * 1024) throw new Error("图片不能超过 5MB");
  const client = new S3Storage();
  const buffer = Buffer.from(await file.arrayBuffer());
  const key = `avatars/${userId}-${crypto.randomUUID()}.${ext}`;
  await client.uploadFile({ fileContent: buffer, fileName: key, contentType: file.type });
  const url = await client.generatePresignedUrl({ key, expireTime: AVATAR_URL_TTL_SECONDS });
  return { key, url };
}

/** 按对象 key 重新生成签名 URL（头像 URL 临近过期时刷新） */
export async function refreshAvatarUrl(key: string): Promise<string | null> {
  try {
    const client = new S3Storage();
    return await client.generatePresignedUrl({ key, expireTime: AVATAR_URL_TTL_SECONDS });
  } catch {
    return null;
  }
}
