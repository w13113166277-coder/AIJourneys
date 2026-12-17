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

/**
 * 初始化/校正管理员账号（不再使用弱默认口令）：
 * - 已有的库内哈希若等于历史弱口令 "123456"：有 ADMIN_PASSWORD 则改为该密码哈希，无则轮换为随机密码并打印日志；
 * - 已有正常哈希但 ADMIN_PASSWORD 环境变量与之不一致：以环境变量为准同步落库（环境变量是托管来源）；
 * - 无哈希：用 ADMIN_PASSWORD，未设置则生成一次性随机密码写入哈希并只在服务端启动日志打印一次。
 */
async function ensureInitialized(): Promise<void> {
  const existing = await getSetting("admin_password_hash");
  const envPassword = process.env.ADMIN_PASSWORD;
  const envUsername = process.env.ADMIN_USERNAME;
  const isLegacyWeak = !!existing && verifyPassword("123456", existing);

  if (existing && !isLegacyWeak) {
    if (envPassword && !verifyPassword(envPassword, existing)) {
      await setSetting("admin_password_hash", hashPassword(envPassword), "管理后台登录密码（scrypt 哈希）");
      clearSettingsCache();
    }
    if (envUsername && (await getSetting("admin_username")) !== envUsername) {
      await setSetting("admin_username", envUsername, "管理后台登录账号");
      clearSettingsCache();
    }
    return;
  }

  const initialPassword = envPassword || randomBytes(18).toString("base64url");
  await setSetting(
    "admin_password_hash",
    hashPassword(initialPassword),
    "管理后台登录密码（scrypt 哈希）",
  );
  await setSetting("admin_username", envUsername || defaultUsername(), "管理后台登录账号");
  clearSettingsCache();
  if (!envPassword) {
    console.warn(
      `[admin-auth] 原弱默认口令已失效，已生成新的管理后台初始密码（账号 ${envUsername || defaultUsername()}）：${initialPassword}，请登录后台立即修改，或通过 ADMIN_PASSWORD 环境变量指定`,
    );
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
    username === expectedUsername ? (envHash ?? dbPasswordHash ?? null) : null;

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
