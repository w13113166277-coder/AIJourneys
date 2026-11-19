import "server-only";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/** 用户名格式：4-20 位，字母开头，字母/数字/下划线 */
export const USERNAME_RE = /^[a-zA-Z][a-zA-Z0-9_]{3,19}$/;

export function isValidUsername(username: string): boolean {
  return USERNAME_RE.test(username);
}

/** 密码强度：8-64 位，须同时包含字母与数字 */
export function passwordStrengthError(password: string): string | null {
  if (password.length < 8 || password.length > 64) return "密码需为 8-64 位";
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return "密码需同时包含字母和数字";
  if (/^\d+$/.test(password) || /^[a-zA-Z]+$/.test(password)) return "密码过于简单，请混合字母和数字";
  return null;
}

/** scrypt 密码哈希，格式：scrypt$salt$hash（均 hex），与后台 admin-auth 一致 */
export function hashUserPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyUserPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, "hex");
  return storedBuf.length === derived.length && timingSafeEqual(storedBuf, derived);
}

/** 登录失败限流（进程内）：同一 username+IP 10 分钟内最多 5 次失败 */
interface FailRecord {
  count: number;
  firstAt: number;
}
const failMap = new Map<string, FailRecord>();
const FAIL_WINDOW_MS = 10 * 60 * 1000;
const FAIL_MAX = 5;

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const rec = failMap.get(key);
  if (!rec || now - rec.firstAt > FAIL_WINDOW_MS) return { allowed: true, retryAfterSec: 0 };
  if (rec.count >= FAIL_MAX) {
    return { allowed: false, retryAfterSec: Math.ceil((FAIL_WINDOW_MS - (now - rec.firstAt)) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const rec = failMap.get(key);
  if (!rec || now - rec.firstAt > FAIL_WINDOW_MS) {
    failMap.set(key, { count: 1, firstAt: now });
  } else {
    rec.count += 1;
  }
  if (failMap.size > 5000) failMap.clear();
}

export function clearLoginFailures(key: string): void {
  failMap.delete(key);
}
