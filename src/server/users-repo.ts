/**
 * 用户数据层
 */
import { getSupabaseClient } from '../storage/database/supabase-client';
import type { SessionUser } from './auth';
import { DEV_OPENID_PREFIX } from './login-mode';
import { AGREEMENT_VERSION } from './agreement';

interface UserRow {
  id: number;
  openid: string;
  unionid: string | null;
  nickname: string;
  avatar_url: string | null;
  avatar_key: string | null;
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
}

const USER_SELECT = 'id, openid, unionid, nickname, avatar_url, avatar_key, bio, gender, region, phone, username, real_name_verified, real_name, real_name_mock, real_name_verified_at, points, create_trip_banned_until, agreement_version, agreed_at';

function toSessionUser(row: UserRow): SessionUser {
  return {
    id: row.id,
    openid: row.openid,
    nickname: row.nickname,
    avatar_url: row.avatar_url,
    bio: row.bio,
    gender: row.gender,
    region: row.region,
    phone: row.phone,
    username: row.username,
    real_name_verified: row.real_name_verified,
    real_name_masked: row.real_name ? row.real_name[0] + '*'.repeat(Math.max(1, row.real_name.length - 1)) : null,
    real_name_mock: row.real_name_mock,
    real_name_verified_at: row.real_name_verified_at,
    points: row.points,
    create_trip_banned_until: row.create_trip_banned_until,
    agreement_version: row.agreement_version,
    agreed_at: row.agreed_at,
  };
}

/** 绑定/更新手机号（用户首次报名填写，或后续修改） */
export async function bindPhone(userId: number, phone: string): Promise<void> {
  const client = getSupabaseClient();
  // 校验手机号未被其他账号占用（含短信登录自动注册的 phone:<phone> 账号），避免同号多账号割裂
  const { data: conflicts, error: qErr } = await client
    .from('users')
    .select('id')
    .eq('phone', phone)
    .neq('id', userId)
    .limit(1);
  if (qErr) throw new Error(`校验手机号失败: ${qErr.message}`);
  if (conflicts && conflicts.length > 0) throw new Error('该手机号已被其他账号绑定，请更换手机号');
  const { error } = await client.from('users').update({ phone }).eq('id', userId);
  if (error) throw new Error(`绑定手机号失败: ${error.message}`);
}

/**
 * 模拟登录用户落库（DEV ONLY，见 src/server/login-mode.ts）
 * - 同一 devKey（浏览器 localStorage 生成并持久化）对应同一模拟用户，可反复登录
 * - 昵称/头像每次登录以面板提交值刷新；手机号仅在用户填写且原档案为空时补绑，
 *   避免模拟登录覆盖后续在报名流程中绑定的手机号
 */
export async function upsertDevUser(params: {
  devKey: string;
  nickname: string;
  avatarUrl: string | null;
  phone: string | null;
}): Promise<SessionUser> {
  const client = getSupabaseClient();
  const openid = `${DEV_OPENID_PREFIX}${params.devKey}`;

  const { data: existing, error: findErr } = await client
    .from('users')
    .select(USER_SELECT)
    .eq('openid', openid)
    .maybeSingle<UserRow>();
  if (findErr) throw new Error(`查询用户失败: ${findErr.message}`);

  if (existing) {
    const { error: updateErr } = await client
      .from('users')
      .update({
        nickname: params.nickname,
        // 未提供头像/手机号时保留已有值，避免重复登录把资料清空
        avatar_url: params.avatarUrl ?? existing.avatar_url,
        phone: existing.phone ?? params.phone,
        last_login_at: new Date().toISOString(),
      })
      .eq('id', existing.id);
    if (updateErr) throw new Error(`更新用户失败: ${updateErr.message}`);
    return toSessionUser({
      ...existing,
      nickname: params.nickname,
      avatar_url: params.avatarUrl ?? existing.avatar_url,
      phone: existing.phone ?? params.phone,
    });
  }

  const { data: inserted, error: insertErr } = await client
    .from('users')
    .insert({
      openid,
      nickname: params.nickname,
      avatar_url: params.avatarUrl,
      phone: params.phone,
    })
    .select(USER_SELECT)
    .single<UserRow>();
  if (insertErr || !inserted) throw new Error(`创建用户失败: ${insertErr?.message ?? '未知'}`);
  return toSessionUser(inserted);
}

export const PHONE_OPENID_PREFIX = 'phone:';

/** 默认昵称：旅行者 + 手机尾号 4 位 */
function defaultNickname(phone: string): string {
  return `旅行者${phone.slice(-4)}`;
}

/** 随机昵称（社交登录首次注册用）：旅行前缀 + 4 位随机数字 */
const NICK_PREFIXES = ['旅行者', '背包客', '追风少年', '露营家', '看海的人', '山风', '云朵收集者', '拾光旅人', '漫游者', '野路子'];
function randomNickname(): string {
  const prefix = NICK_PREFIXES[Math.floor(Math.random() * NICK_PREFIXES.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}${num}`;
}

/** 随机头像：服务端生成 SVG data URI（渐变底 + 随机户外 emoji） */
export function randomAvatarDataUri(seed: string): string {
  const palettes: Array<[string, string]> = [
    ['#10B981', '#38BDF8'],
    ['#F59E0B', '#FB7185'],
    ['#8B5CF6', '#38BDF8'],
    ['#FB7185', '#F59E0B'],
    ['#059669', '#84CC16'],
    ['#38BDF8', '#8B5CF6'],
    ['#F97316', '#FACC15'],
    ['#14B8A6', '#A3E635'],
  ];
  const emojis = ['🏕️', '🎒', '🧭', '⛰️', '🌊', '🚴', '🏄', '🪂'];
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const [c1, c2] = palettes[hash % palettes.length];
  const emoji = emojis[(hash >>> 3) % emojis.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="96" height="96" rx="48" fill="url(#g)"/><text x="48" y="62" font-size="44" text-anchor="middle">${emoji}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * 按手机号查找用户（只读，不创建）；用于短信发送时区分「登录/注册」模板
 */
export async function findUserByPhone(phone: string): Promise<SessionUser | null> {
  const client = getSupabaseClient();
  const openid = `${PHONE_OPENID_PREFIX}${phone}`;
  const { data, error } = await client
    .from('users')
    .select(USER_SELECT)
    .eq('openid', openid)
    .maybeSingle<UserRow>();
  if (error) throw new Error(`查询用户失败: ${error.message}`);
  return data ? toSessionUser(data) : null;
}

/**
 * 按绑定的手机号查找用户（users.phone 字段）；用于短信找回/改密
 * （覆盖手机号注册用户与绑定过手机号的用户名/微信/支付宝用户）
 */
export async function findUserByBoundPhone(phone: string): Promise<SessionUser | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('users')
    .select(USER_SELECT)
    .eq('phone', phone)
    .limit(1)
    .maybeSingle<UserRow>();
  if (error) throw new Error(`查询用户失败: ${error.message}`);
  return data ? toSessionUser(data) : null;
}

/**
 * 手机号验证码登录落库：按 phone:openid 查找，不存在则自动注册
 * （默认昵称 + 随机头像 + 手机号入库）；已存在则刷新登录时间
 */
export async function findOrCreatePhoneUser(phone: string): Promise<SessionUser> {
  const client = getSupabaseClient();
  const openid = `${PHONE_OPENID_PREFIX}${phone}`;

  const { data: existing, error: findErr } = await client
    .from('users')
    .select(USER_SELECT)
    .eq('openid', openid)
    .maybeSingle<UserRow>();
  if (findErr) throw new Error(`查询用户失败: ${findErr.message}`);

  if (existing) {
    const updates: Record<string, unknown> = { last_login_at: new Date().toISOString() };
    if (!existing.phone) updates.phone = phone;
    const { error: updateErr } = await client.from('users').update(updates).eq('id', existing.id);
    if (updateErr) throw new Error(`更新用户失败: ${updateErr.message}`);
    return toSessionUser({ ...existing, phone: existing.phone ?? phone });
  }

  const { data: inserted, error: insertErr } = await client
    .from('users')
    .insert({
      openid,
      nickname: defaultNickname(phone),
      avatar_url: randomAvatarDataUri(openid),
      phone,
    })
    .select(USER_SELECT)
    .single<UserRow>();
  if (insertErr || !inserted) throw new Error(`创建用户失败: ${insertErr?.message ?? '未知'}`);
  return toSessionUser(inserted);
}

/**
 * 禁发起状态刷新：禁令到期则积分清零并解除（满一个月重置为 0 的规则）
 * 返回最新的 (points, bannedUntil)
 */
export async function refreshBanIfExpired(userId: number): Promise<{ points: number; bannedUntil: string | null }> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('users')
    .select('points, create_trip_banned_until')
    .eq('id', userId)
    .maybeSingle<{ points: number; create_trip_banned_until: string | null }>();
  if (error) throw new Error(`查询用户积分失败: ${error.message}`);
  if (!data) return { points: 0, bannedUntil: null };

  const until = data.create_trip_banned_until;
  if (until && new Date(until).getTime() <= Date.now()) {
    const { error: resetErr } = await client
      .from('users')
      .update({ points: 0, create_trip_banned_until: null })
      .eq('id', userId);
    if (resetErr) throw new Error(`重置积分失败: ${resetErr.message}`);
    return { points: 0, bannedUntil: null };
  }
  return { points: data.points, bannedUntil: until };
}

export interface PointsChange {
  points: number;
  bannedUntil: string | null;
  newlyBanned: boolean;
}

/**
 * 调整用户积分（评价折算给发起人）；积分被扣为负时触发 30 天禁发起
 * delta 可正可负；返回调整后的状态
 */
export async function adjustUserPoints(userId: number, delta: number): Promise<PointsChange> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('users')
    .select('points, create_trip_banned_until')
    .eq('id', userId)
    .maybeSingle<{ points: number; create_trip_banned_until: string | null }>();
  if (error) throw new Error(`查询用户积分失败: ${error.message}`);
  const current = data?.points ?? 0;
  const currentBan = data?.create_trip_banned_until ?? null;
  const banActive = currentBan !== null && new Date(currentBan).getTime() > Date.now();

  const next = current + delta;
  let bannedUntil = currentBan;
  let newlyBanned = false;
  if (next < 0 && !banActive) {
    bannedUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    newlyBanned = true;
  }

  const { error: updateErr } = await client
    .from('users')
    .update({ points: next, create_trip_banned_until: bannedUntil })
    .eq('id', userId);
  if (updateErr) throw new Error(`更新用户积分失败: ${updateErr.message}`);
  return { points: next, bannedUntil, newlyBanned };
}

// ============ 用户名 / 手机号 / 支付宝登录 ============

export const USERNAME_OPENID_PREFIX = 'user:';
export const ALIPAY_OPENID_PREFIX = 'alipay:';

export class UserRepoError extends Error {
  constructor(
    message: string,
    public code: 'USERNAME_TAKEN' | 'USER_NOT_FOUND' | 'PASSWORD_WRONG' | 'ALIPAY_BOUND',
  ) {
    super(message);
    this.name = 'UserRepoError';
  }
}

/** 用户名是否已被占用（大小写不敏感） */
export async function isUsernameTaken(username: string): Promise<boolean> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('users')
    .select('id')
    .ilike('username', username)
    .limit(1)
    .maybeSingle<{ id: number }>();
  if (error) throw new Error(`查询用户名失败: ${error.message}`);
  return data !== null;
}

/** 用户名注册：创建用户（openid = user:<username 小写>），默认昵称/随机头像；注册即记录协议同意 */
export async function createUsernameUser(params: {
  username: string;
  passwordHash: string;
  nickname?: string;
}): Promise<SessionUser> {
  const client = getSupabaseClient();
  const username = params.username.trim();
  if (await isUsernameTaken(username)) {
    throw new UserRepoError('该用户名已被注册，换一个试试', 'USERNAME_TAKEN');
  }
  const openid = `${USERNAME_OPENID_PREFIX}${username.toLowerCase()}`;
  const { data: inserted, error } = await client
    .from('users')
    .insert({
      openid,
      username,
      password_hash: params.passwordHash,
      nickname: params.nickname?.trim() || username,
      avatar_url: randomAvatarDataUri(openid),
      agreement_version: AGREEMENT_VERSION,
      agreed_at: new Date().toISOString(),
    })
    .select(USER_SELECT)
    .single<UserRow>();
  if (error || !inserted) {
    if (error?.code === '23505') throw new UserRepoError('该用户名已被注册，换一个试试', 'USERNAME_TAKEN');
    throw new Error(`注册用户失败: ${error?.message ?? '未知'}`);
  }
  return toSessionUser(inserted);
}

/** 按用户名查用户（含密码哈希，用于登录校验；大小写不敏感） */
export async function findUserForPasswordLogin(username: string): Promise<{
  user: SessionUser;
  passwordHash: string | null;
}> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('users')
    .select(`${USER_SELECT}, password_hash`)
    .ilike('username', username.trim())
    .maybeSingle<UserRow & { password_hash: string | null }>();
  if (error) throw new Error(`查询用户失败: ${error.message}`);
  if (!data) throw new UserRepoError('用户名或密码不正确', 'USER_NOT_FOUND');
  const { password_hash, ...row } = data;
  return { user: toSessionUser(row), passwordHash: password_hash };
}

/** 登录成功刷新登录时间 */
export async function touchLastLogin(userId: number): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client
    .from('users')
    .update({ last_login_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw new Error(`更新登录时间失败: ${error.message}`);
}

/** 修改密码（需校验旧密码后由路由调用） */
export async function updateUserPassword(userId: number, passwordHash: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.from('users').update({ password_hash: passwordHash }).eq('id', userId);
  if (error) throw new Error(`修改密码失败: ${error.message}`);
}

/** 查询用户当前密码哈希（修改密码前校验旧密码） */
export async function getUserPasswordHash(userId: number): Promise<string | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('users')
    .select('password_hash')
    .eq('id', userId)
    .maybeSingle<{ password_hash: string | null }>();
  if (error) throw new Error(`查询用户失败: ${error.message}`);
  return data?.password_hash ?? null;
}

/** 支付宝登录落库：按 alipay:<userId> 查找/创建，刷新昵称头像 */
export async function findOrCreateAlipayUser(profile: {
  alipayUserId: string;
  nickname: string | null;
  avatar: string | null;
  mobile: string | null;
}): Promise<SessionUser> {
  const client = getSupabaseClient();
  const openid = `${ALIPAY_OPENID_PREFIX}${profile.alipayUserId}`;

  const { data: existing, error: findErr } = await client
    .from('users')
    .select(USER_SELECT)
    .eq('openid', openid)
    .maybeSingle<UserRow>();
  if (findErr) throw new Error(`查询用户失败: ${findErr.message}`);

  if (existing) {
    // 已存在：仅刷新登录时间，不覆盖用户已设置的昵称/头像
    const { error: updateErr } = await client
      .from('users')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', existing.id);
    if (updateErr) throw new Error(`更新用户失败: ${updateErr.message}`);
    return toSessionUser(existing);
  }

  // 首次登录：优先用支付宝真实昵称/头像，缺失才随机兜底
  const { data: inserted, error: insertErr } = await client
    .from('users')
    .insert({
      openid,
      nickname: profile.nickname || randomNickname(),
      avatar_url: profile.avatar || randomAvatarDataUri(openid),
      phone: profile.mobile || null,
    })
    .select(USER_SELECT)
    .single<UserRow>();
  if (insertErr || !inserted) throw new Error(`创建用户失败: ${insertErr?.message ?? '未知'}`);
  return toSessionUser(inserted);
}

/** 标记实名认证通过（保存实名信息，展示层脱敏） */
export async function markRealNameVerified(params: {
  userId: number;
  realName: string;
  certNo: string;
  mock: boolean;
}): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client
    .from('users')
    .update({
      real_name_verified: true,
      real_name: params.realName,
      real_name_cert_no: params.certNo,
      real_name_mock: params.mock,
      real_name_verified_at: new Date().toISOString(),
    })
    .eq('id', params.userId);
  if (error) throw new Error(`保存实名信息失败: ${error.message}`);
}

export interface UpdateProfileInput {
  nickname?: string;
  bio?: string | null;
  gender?: string | null;
  region?: string | null;
}

/** 更新个人资料（昵称/签名/性别/地区），返回更新后的会话用户 */
export async function updateUserProfile(userId: number, input: UpdateProfileInput): Promise<SessionUser> {
  const client = getSupabaseClient();
  const patch: Record<string, unknown> = {};
  if (input.nickname != null) patch.nickname = input.nickname.slice(0, 24);
  if (input.bio !== undefined) patch.bio = input.bio ? input.bio.slice(0, 140) : null;
  if (input.gender !== undefined) patch.gender = input.gender || null;
  if (input.region !== undefined) patch.region = input.region ? input.region.slice(0, 32) : null;
  if (Object.keys(patch).length > 0) {
    const { error } = await client.from('users').update(patch).eq('id', userId);
    if (error) throw new Error(`更新资料失败: ${error.message}`);
  }
  const { data, error } = await client.from('users').select(USER_SELECT).eq('id', userId).single<UserRow>();
  if (error || !data) throw new Error(`读取用户失败: ${error?.message ?? '未知'}`);
  return toSessionUser(data);
}

/** 更新头像（存对象存储 key 与签名 URL） */
export async function updateUserAvatar(userId: number, avatarKey: string, avatarUrl: string): Promise<SessionUser> {
  const client = getSupabaseClient();
  const { error } = await client
    .from('users')
    .update({ avatar_key: avatarKey, avatar_url: avatarUrl })
    .eq('id', userId);
  if (error) throw new Error(`更新头像失败: ${error.message}`);
  const { data, error: qErr } = await client.from('users').select(USER_SELECT).eq('id', userId).single<UserRow>();
  if (qErr || !data) throw new Error(`读取用户失败: ${qErr?.message ?? '未知'}`);
  return toSessionUser(data);
}

/** 注销账号：删除我发起的旅行（级联）+ 删除用户（级联会话/攻略/收藏/评论/评价/通知等；参与者外键置空保留姓名快照） */
export async function deleteUserAccount(userId: number): Promise<void> {
  const client = getSupabaseClient();
  // 我发起的旅行级联删除（参与者/群聊/费用/清单随 trips.id cascade 清掉）
  const { error: tripErr } = await client.from("trips").delete().eq("creator_id", userId);
  if (tripErr) throw new Error(`删除旅行失败: ${tripErr.message}`);
  // 删除用户本身（auth_sessions/guides/favorites/guide_reviews/guide_comments/guide_likes/notifications/trip_comments/chat_messages/trip_expenses 等按 users.id cascade；trip_participants.user_id 置空）
  const { error: userErr } = await client.from("users").delete().eq("id", userId);
  if (userErr) throw new Error(`删除账号失败: ${userErr.message}`);
}
