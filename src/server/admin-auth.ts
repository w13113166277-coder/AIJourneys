import "server-only";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { getSetting, setSetting, clearSettingsCache } from "./settings-repo";

export const ADMIN_COOKIE = "qw_admin_session";
const SESSION_TTL_DAYS = 7;
/** 生产 HTTPS 环境才带 Secure，开发/预览（HTTP）下 Secure cookie 不会被浏览器回传 */
const COOKIE_SECURE = process.env.COZE_PROJECT_ENV === "PROD";

/** 环境变量优先；DB 配置兜底（后台可改） */
function defaultUsername(): string {
  return process.env.ADMIN_USERNAME || "admin";
}

/** scrypt 密码哈希，格式：scrypt$salt$hash（均 hex） */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, "hex");
  return storedBuf.length === derived.length && timingSafeEqual(storedBuf, derived);
}

/** 开发测试默认密码（仅在未初始化时写入；生产可由 ADMIN_PASSWORD 覆盖） */
const DEFAULT_ADMIN_PASSWORD = "123456";

/**
 * 管理后台是否处于开发登录模式（与用户端共用 SIMULATE_LOGIN 开关）
 * SIMULATE_LOGIN 未显式设置时，非生产环境默认开启
 */
export function adminDevLoginEnabled(): boolean {
  const flag = process.env.SIMULATE_LOGIN;
  if (flag === "true" || flag === "1") return true;
  if (flag === "false" || flag === "0") return false;
  return process.env.COZE_PROJECT_ENV !== "PROD";
}

async function ensureInitialized(): Promise<void> {
  const existing = await getSetting("admin_password_hash");
  if (!existing) {
    await setSetting(
      "admin_password_hash",
      hashPassword(DEFAULT_ADMIN_PASSWORD),
      `管理后台登录密码（scrypt 哈希），默认密码 ${DEFAULT_ADMIN_PASSWORD}，请尽快修改`,
    );
    await setSetting("admin_username", defaultUsername(), "管理后台登录账号");
    clearSettingsCache();
  }
}

export interface AdminSession {
  username: string;
}

/** 校验账号密码；成功创建会话并写 HttpOnly cookie */
export async function loginAdmin(
  username: string,
  password: string,
  userAgent: string | null,
): Promise<boolean> {
  await ensureInitialized();
  const [dbUsername, dbPasswordHash] = await Promise.all([
    getSetting("admin_username"),
    getSetting("admin_password_hash"),
  ]);
  const expectedUsername = process.env.ADMIN_USERNAME || dbUsername || defaultUsername();
  const envHash = process.env.ADMIN_PASSWORD ? hashPassword(process.env.ADMIN_PASSWORD) : null;
  const expectedHash =
    username === expectedUsername ? (envHash ?? dbPasswordHash ?? hashPassword(DEFAULT_ADMIN_PASSWORD)) : null;

  if (username !== expectedUsername || !expectedHash || !verifyPassword(password, expectedHash)) {
    return false;
  }

  await issueAdminSession(username, userAgent);
  return true;
}

/**
 * 开发模式一键登录（DEV ONLY）：跳过口令校验，直接以默认管理员身份签发会话。
 * 生产环境或 SIMULATE_LOGIN=false 时返回 false（路由据此返回 404）。
 */
export async function devLoginAdmin(userAgent: string | null): Promise<boolean> {
  if (!adminDevLoginEnabled()) return false;
  const username = process.env.ADMIN_USERNAME || (await getSetting("admin_username")) || defaultUsername();
  await ensureInitialized();
  await issueAdminSession(username, userAgent);
  return true;
}

/** 创建 admin_sessions 记录并写 HttpOnly cookie（账号密码登录与开发一键登录共用） */
async function issueAdminSession(username: string, userAgent: string | null): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAtDate = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const expiresAt = expiresAtDate.toISOString();

  const supabase = getSupabaseClient();
  const { error } = await supabase.from("admin_sessions").insert({
    token_hash: tokenHash,
    username,
    user_agent: userAgent?.slice(0, 256) ?? null,
    expires_at: expiresAt,
  });
  if (error) throw new Error(`创建管理会话失败: ${error.message}`);

  const jar = await cookies();
  jar.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: COOKIE_SECURE,
    path: "/",
    expires: expiresAtDate,
  });
}

/** 通过 cookie 取当前管理员会话（Route Handler 用，自动清理过期记录） */
export async function getAdminSession(): Promise<AdminSession | null> {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const supabase = getSupabaseClient();
  const { data } = await supabase
    .from("admin_sessions")
    .select("username, expires_at")
    .eq("token_hash", tokenHash)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  return data ? { username: data.username as string } : null;
}

/** 轻量会话校验（middleware 用：直接走 Supabase REST，Web Crypto，Edge runtime 兼容） */
export async function checkAdminSessionToken(
  token: string,
): Promise<{ username: string } | null> {
  const url = process.env.COZE_SUPABASE_URL;
  const key =
    process.env.COZE_SUPABASE_SERVICE_ROLE_KEY || process.env.COZE_SUPABASE_ANON_KEY;
  if (!url || !key) return null;

  const tokenHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hashHex = Array.from(new Uint8Array(tokenHash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const nowIso = new Date().toISOString();

  const res = await fetch(
    `${url}/rest/v1/admin_sessions?select=username&token_hash=eq.${encodeURIComponent(hashHex)}&expires_at=gt.${encodeURIComponent(nowIso)}&limit=1`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store" },
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ username: string }>;
  return rows[0] ? { username: rows[0].username } : null;
}

export async function logoutAdmin(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (token) {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const supabase = getSupabaseClient();
    await supabase.from("admin_sessions").delete().eq("token_hash", tokenHash);
  }
  jar.delete(ADMIN_COOKIE);
}

/** 修改管理员密码（校验旧密码） */
export async function changeAdminPassword(
  oldPassword: string,
  newPassword: string,
): Promise<{ ok: boolean; error?: string }> {
  await ensureInitialized();
  const storedHash = await getSetting("admin_password_hash");
  if (!storedHash || !verifyPassword(oldPassword, storedHash)) {
    return { ok: false, error: "原密码不正确" };
  }
  if (process.env.ADMIN_PASSWORD) {
    return { ok: false, error: "密码由环境变量 ADMIN_PASSWORD 托管，请在部署环境中修改" };
  }
  if (newPassword.length < 6) return { ok: false, error: "新密码至少 6 位" };
  await setSetting("admin_password_hash", hashPassword(newPassword));
  clearSettingsCache("admin_password_hash");
  return { ok: true };
}
