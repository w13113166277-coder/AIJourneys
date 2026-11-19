/**
 * 登录会话管理
 * cookie 存明文随机 token（HttpOnly），数据库只存 sha256 摘要，固定 30 天有效期
 */
import { createHash, randomBytes } from 'crypto';
import { cookies } from 'next/headers';
import { getSupabaseClient } from '../storage/database/supabase-client';

export const SESSION_COOKIE = 'qw_session';
export const OAUTH_STATE_COOKIE = 'qw_oauth_state';
export const OAUTH_REDIRECT_COOKIE = 'qw_oauth_redirect';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** 滑动续期窗口：剩余有效期不足 7 天时，活跃请求自动顺延 30 天 */
export const SESSION_REFRESH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** 会话 Cookie 统一属性（HttpOnly 持久化，刷新/重开浏览器/App 重启后仍自动携带） */
export function sessionCookieOptions(expiresAt: Date): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  expires: Date;
  maxAge: number;
} {
  return {
    httpOnly: true,
    secure: process.env.COZE_PROJECT_ENV === 'PROD',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export interface SessionUser {
  id: number;
  openid: string;
  nickname: string;
  avatar_url: string | null;
  /** 个性签名 */
  bio?: string | null;
  /** 性别（male/female/secret 或 null） */
  gender?: string | null;
  /** 地区 */
  region?: string | null;
  phone: string | null;
  username: string | null;
  real_name_verified: boolean;
  /** 实名姓名脱敏（张*三） */
  real_name_masked: string | null;
  /** 实名是否为模拟认证（开发环境） */
  real_name_mock: boolean;
  real_name_verified_at: string | null;
  points: number;
  create_trip_banned_until: string | null;
  /** 已同意的协议版本（未同意为 null） */
  agreement_version: string | null;
  /** 协议同意时间 */
  agreed_at: string | null;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newSessionToken(): string {
  return randomBytes(32).toString('hex');
}

export function newOauthState(): string {
  return randomBytes(16).toString('hex');
}

/** 账号被管理员禁用错误（登录路由据此返回 403 ACCOUNT_DISABLED） */
export class AccountDisabledError extends Error {
  constructor() {
    super('账号已被禁用');
    this.name = 'AccountDisabledError';
  }
}

/** 创建会话：返回明文 token（由调用方写入 cookie）与过期时间；禁用账号拒绝登录 */
export async function createSession(userId: number, userAgent: string | null): Promise<{ token: string; expiresAt: Date }> {
  const client = getSupabaseClient();
  const { data: userRow, error: uErr } = await client
    .from('users')
    .select('status')
    .eq('id', userId)
    .maybeSingle<{ status: string }>();
  if (uErr) throw new Error(`校验账号状态失败: ${uErr.message}`);
  if (userRow?.status === 'disabled') throw new AccountDisabledError();
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const { error } = await client.from('auth_sessions').insert({
    token_hash: hashToken(token),
    user_id: userId,
    user_agent: userAgent?.slice(0, 256) ?? null,
    expires_at: expiresAt.toISOString(),
  });
  if (error) throw new Error(`创建会话失败: ${error.message}`);
  return { token, expiresAt };
}

/** 按 token 查用户（过期/不存在返回 null，顺手清理过期会话） */
export async function getUserByToken(token: string): Promise<SessionUser | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('auth_sessions')
    .select('id, expires_at, users ( id, openid, nickname, avatar_url, bio, gender, region, phone, username, real_name_verified, real_name, real_name_mock, real_name_verified_at, points, create_trip_banned_until, agreement_version, agreed_at, status )')
    .eq('token_hash', hashToken(token))
    .maybeSingle<{
      id: number;
      expires_at: string;
      users: {
        id: number;
        openid: string;
        nickname: string;
        avatar_url: string | null;
        bio: string | null;
        gender: string | null;
        region: string | null;
        phone: string | null;
        username: string | null;
        real_name_verified: boolean;
        real_name: string | null;
        real_name_mock: boolean;
        real_name_verified_at: string | null;
        points: number;
        create_trip_banned_until: string | null;
        agreement_version: string | null;
        agreed_at: string | null;
        status: string;
      } | null;
    }>();
  if (error) throw new Error(`查询会话失败: ${error.message}`);
  if (!data || !data.users) return null;

  // 被管理员禁用：吊销会话，视为未登录
  if (data.users.status === 'disabled') {
    await client.from('auth_sessions').delete().eq('id', data.id);
    return null;
  }

  if (new Date(data.expires_at).getTime() <= Date.now()) {
    await client.from('auth_sessions').delete().eq('id', data.id);
    return null;
  }
  const u = data.users;
  return {
    id: u.id,
    openid: u.openid,
    nickname: u.nickname,
    avatar_url: u.avatar_url,
    bio: u.bio,
    gender: u.gender,
    region: u.region,
    phone: u.phone,
    username: u.username,
    real_name_verified: u.real_name_verified,
    real_name_masked: u.real_name ? u.real_name[0] + '*'.repeat(Math.max(1, u.real_name.length - 1)) : null,
    real_name_mock: u.real_name_mock,
    real_name_verified_at: u.real_name_verified_at,
    points: u.points,
    create_trip_banned_until: u.create_trip_banned_until,
    agreement_version: u.agreement_version,
    agreed_at: u.agreed_at,
  };
}

export async function deleteSession(token: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.from('auth_sessions').delete().eq('token_hash', hashToken(token));
  if (error) throw new Error(`销毁会话失败: ${error.message}`);
}

/** 从当前请求 cookie 中取登录用户（未登录返回 null） */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return getUserByToken(token);
}

/**
 * 从当前请求 cookie 取登录用户，并做滑动续期：
 * 会话剩余有效期不足 SESSION_REFRESH_WINDOW_MS（7 天）时，
 * 延长 DB expires_at 与 Cookie maxAge 到 30 天后（活跃用户永不掉线；30 天不活跃才过期）。
 *
 * 仅用于 GET 类高频只读路由（如 /api/auth/me），避免每个请求都写库。
 */
export async function getCurrentUserTouchSession(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const client = getSupabaseClient();
  const { data, error } = await client
    .from('auth_sessions')
    .select('id, expires_at, users ( id, openid, nickname, avatar_url, bio, gender, region, phone, username, real_name_verified, real_name, real_name_mock, real_name_verified_at, points, create_trip_banned_until, agreement_version, agreed_at, status )')
    .eq('token_hash', hashToken(token))
    .maybeSingle<{
      id: number;
      expires_at: string;
      users: {
        id: number;
        openid: string;
        nickname: string;
        avatar_url: string | null;
        bio: string | null;
        gender: string | null;
        region: string | null;
        phone: string | null;
        username: string | null;
        real_name_verified: boolean;
        real_name: string | null;
        real_name_mock: boolean;
        real_name_verified_at: string | null;
        points: number;
        create_trip_banned_until: string | null;
        agreement_version: string | null;
        agreed_at: string | null;
        status: string;
      } | null;
    }>();
  if (error) throw new Error(`查询会话失败: ${error.message}`);
  if (!data || !data.users) return null;

  // 被管理员禁用：吊销会话，视为未登录（与 getUserByToken 保持一致）
  if (data.users.status === 'disabled') {
    await client.from('auth_sessions').delete().eq('id', data.id);
    return null;
  }

  const expiresAtMs = new Date(data.expires_at).getTime();
  if (expiresAtMs <= Date.now()) {
    await client.from('auth_sessions').delete().eq('id', data.id);
    return null;
  }

  // 剩余不足 7 天 → 顺延（DB + Cookie 同步）
  if (expiresAtMs - Date.now() < SESSION_REFRESH_WINDOW_MS) {
    const newExpiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await client.from('auth_sessions').update({ expires_at: newExpiresAt.toISOString() }).eq('id', data.id);
    store.set(SESSION_COOKIE, token, sessionCookieOptions(newExpiresAt));
  }

  const u = data.users;
  return {
    id: u.id,
    openid: u.openid,
    nickname: u.nickname,
    avatar_url: u.avatar_url,
    bio: u.bio,
    gender: u.gender,
    region: u.region,
    phone: u.phone,
    username: u.username,
    real_name_verified: u.real_name_verified,
    real_name_masked: u.real_name ? u.real_name[0] + '*'.repeat(Math.max(1, u.real_name.length - 1)) : null,
    real_name_mock: u.real_name_mock,
    real_name_verified_at: u.real_name_verified_at,
    points: u.points,
    create_trip_banned_until: u.create_trip_banned_until,
    agreement_version: u.agreement_version,
    agreed_at: u.agreed_at,
  };
}

/** 读取并清除 oauth state（回调校验防 CSRF） */
export async function readOauthState(): Promise<string | null> {
  const store = await cookies();
  return store.get(OAUTH_STATE_COOKIE)?.value ?? null;
}
