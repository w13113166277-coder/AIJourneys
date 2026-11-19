/**
 * Edge runtime 兼容的管理会话校验（供 middleware 使用）：
 * 仅依赖 Web Crypto + fetch 走 Supabase REST，不引入 node:crypto / server-only。
 */
export const ADMIN_COOKIE = "qw_admin_session";

export async function checkAdminSessionToken(
  token: string,
): Promise<{ username: string } | null> {
  const url = process.env.COZE_SUPABASE_URL;
  const key =
    process.env.COZE_SUPABASE_SERVICE_ROLE_KEY || process.env.COZE_SUPABASE_ANON_KEY;
  if (!url || !key) return null;

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hashHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const nowIso = new Date().toISOString();

  const res = await fetch(
    `${url}/rest/v1/admin_sessions?select=username&token_hash=eq.${encodeURIComponent(
      hashHex,
    )}&expires_at=gt.${encodeURIComponent(nowIso)}&limit=1`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store" },
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ username: string }>;
  return rows[0] ? { username: rows[0].username } : null;
}
