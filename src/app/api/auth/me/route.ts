import { NextResponse } from 'next/server';
import { getCurrentUserTouchSession } from '@/server/auth';
import { userLevel } from '@/lib/level';
import { getSupabaseClient } from '@/storage/database/supabase-client';
import { refreshAvatarUrl } from '@/server/avatar-service';
import { isDemoOpenid } from '@/server/demo-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  // 使用滑动续期版本：活跃用户会话剩余不足 7 天时自动顺延 30 天
  const user = await getCurrentUserTouchSession();
  if (!user) {
    return NextResponse.json({ user: null });
  }

  // 头像签名 URL 保鲜：对象存储头像（avatar_key 存在）每次 me 查询时重新生成 30 天 URL
  let avatarUrl = user.avatar_url;
  try {
    const client = getSupabaseClient();
    const { data } = await client.from('users').select('avatar_key').eq('id', user.id).maybeSingle();
    const avatarKey = (data as { avatar_key: string | null } | null)?.avatar_key ?? null;
    if (avatarKey) {
      const fresh = await refreshAvatarUrl(avatarKey);
      if (fresh && fresh !== user.avatar_url) {
        avatarUrl = fresh;
        await client.from('users').update({ avatar_url: fresh }).eq('id', user.id);
      }
    }
  } catch (e) {
    console.error('[auth/me] 刷新头像 URL 失败', e);
  }

  const bannedUntil = user.create_trip_banned_until ? new Date(user.create_trip_banned_until).getTime() : null;
  return NextResponse.json({
    user: {
      id: user.id,
      openid: user.openid,
      nickname: user.nickname,
      avatar_url: avatarUrl,
      bio: user.bio ?? null,
      gender: user.gender ?? null,
      region: user.region ?? null,
      phone: user.phone,
      username: user.username,
      real_name_verified: user.real_name_verified,
      real_name: user.real_name_masked,
      real_name_mock: user.real_name_mock,
      real_name_verified_at: user.real_name_verified_at,
      points: user.points,
      level: userLevel(user.points),
      create_trip_banned: bannedUntil ? bannedUntil > Date.now() : false,
      banned_until: bannedUntil && bannedUntil > Date.now() ? user.create_trip_banned_until : null,
      agreement_version: user.agreement_version,
      agreed_at: user.agreed_at,
      is_demo: isDemoOpenid(user.openid),
    },
  });
}
