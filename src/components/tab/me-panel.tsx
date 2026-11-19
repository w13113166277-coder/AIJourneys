'use client';

import { useEffect, useRef, useState } from 'react';
import { BadgeCheck, BookOpen, Camera, ChevronDown, ChevronRight, FileText, Heart, LogOut, NotebookPen, Phone, ShieldAlert, ShieldCheck, Star, Trash2, UserRoundPen } from 'lucide-react';
import { toast } from 'sonner';
import type { CurrentUser } from '@/lib/types';
import { UserAvatar } from '@/components/user/user-avatar';
import { EmptyState, ListSkeleton } from '@/components/common/states';
import { PullToRefresh } from '@/components/common/pull-to-refresh';
import { Pressable } from '@/components/common/pressable';
import { LegalDocSheet } from '@/components/legal/legal-doc-sheet';
import { ProfileSheet } from '@/components/me/profile-sheet';
import { EditGuideSheet } from '@/components/me/edit-guide-sheet';
import { MyContentSheet, type MyContentMode } from '@/components/me/my-content-sheet';
import { FavoritesToTripSheet } from '@/components/guide/favorites-to-trip-sheet';
import { deleteMyGuide, fetchMyFavorites, fetchMyGuides, fetchMyReviews, toggleFavorite, uploadAvatar } from '@/lib/api';
import type { GuideSummary, MyReviewItem, PoiCard } from '@/lib/types';
import type { LatLng } from '@/lib/geo';
import { userLevel } from '@/lib/level';
import { useAuthConfig } from '@/hooks/use-auth-config';
import { cn } from '@/lib/utils';

/** 头像压缩：canvas 居中裁剪 256x256 JPEG，减少上传体积 */
async function compressAvatar(file: File, size = 256, quality = 0.85): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布');
  const side = Math.min(bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('图片压缩失败'))), 'image/jpeg', quality);
  });
  return new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
}

/** 我的内容入口卡片行 */
function ContentEntry(props: {
  icon: React.ReactNode;
  title: string;
  count: number;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className="tap-highlight-none flex w-full items-center gap-2.5 border-b border-ink/[0.04] px-3.5 py-3 text-left transition last:border-0 active:bg-ink/[0.03]"
    >
      {props.icon}
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-ink">{props.title}</span>
        <span className="block text-[10.5px] text-ink-soft">{props.desc}</span>
      </span>
      {props.count > 0 && (
        <span className="shrink-0 rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-bold text-ink-soft">{props.count}</span>
      )}
      <ChevronRight className="h-4 w-4 shrink-0 text-ink-soft/50" />
    </button>
  );
}

export function MePanel(props: {
  user: CurrentUser | null;
  onRequireLogin: () => void;
  onRequireRealname: () => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
  onOpenPoi: (poiId: number) => void;
  onOpenGuide: (guide: GuideSummary) => void;
  /** 打开使用指南 */
  onOpenHelp: () => void;
  /** 打开权限说明 */
  onOpenPermissions: () => void;
  /** 修改绑定手机号（手机号已绑定时可点击手机号卡片） */
  onChangePhone?: () => void;
  /** 头像/资料更新后刷新全局用户态 */
  onUserChanged?: () => void;
  origin: LatLng | null;
}) {
  const [legalDoc, setLegalDoc] = useState<'terms' | 'disclaimer' | null>(null);
  const [favorites, setFavorites] = useState<PoiCard[]>([]);
  const [guides, setGuides] = useState<GuideSummary[]>([]);
  const [reviews, setReviews] = useState<MyReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [editingGuide, setEditingGuide] = useState<GuideSummary | null>(null);
  const [favTripOpen, setFavTripOpen] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [showLevelRules, setShowLevelRules] = useState(false);
  const [contentSheet, setContentSheet] = useState<MyContentMode | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const authConfig = useAuthConfig();
  /** 实名认证功能开关：本轮暂时隐藏实名卡片（代码保留，realname_required=true 恢复展示与引导） */
  const realnameEnabled = authConfig?.realname_required === true;

  const load = async (): Promise<void> => {
    if (!props.user) return;
    try {
      const [fav, mine, revs] = await Promise.all([fetchMyFavorites(props.origin), fetchMyGuides(), fetchMyReviews()]);
      setFavorites(fav.items);
      setGuides(mine.guides);
      setReviews(revs.reviews);
    } catch {
      // 静默
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (props.user) {
      setLoading(true);
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.user?.id]);

  if (!props.user) {
    return (
      <div className="h-full pb-24">
        <header className="safe-top px-4 pb-2 pt-3">
          <h1 className="text-[20px] font-extrabold tracking-tight text-ink">我的</h1>
        </header>
        <EmptyState
          icon="🎒"
          title="登录开启你的旅行小背包"
          desc="收藏、攻略、行程、群聊，一个背包全装下"
          actionText="去登录 / 注册"
          onAction={props.onRequireLogin}
        />
        <div className="px-4">
          <button
            type="button"
            onClick={props.onOpenHelp}
            className="tap-highlight-none flex w-full items-center gap-2.5 rounded-2xl bg-white px-3.5 py-2.5 text-left shadow-sm shadow-ink/[0.04] transition active:scale-[0.99]"
          >
            <BookOpen className="h-4 w-4 shrink-0 text-mint-deep" />
            <span className="flex-1 text-xs font-semibold text-ink">使用指南</span>
            <span className="text-[10px] text-ink-soft">快速上手 · 常见问题</span>
          </button>
        </div>
      </div>
    );
  }

  const user = props.user;
  const banned = user.create_trip_banned_until && new Date(user.create_trip_banned_until).getTime() > Date.now();
  const points = user.points ?? 0;
  const level = userLevel(points);
  const progressPct = points < 0 ? 0 : Math.min(100, points % 100);
  const nextLevelGap = points < 0 ? 0 : 100 - (points % 100);

  const doDeleteGuide = async (g: GuideSummary): Promise<void> => {
    if (!window.confirm('确定删除这份攻略吗？')) return;
    try {
      await deleteMyGuide(g.id);
      setGuides((prev) => prev.filter((x) => x.id !== g.id));
      toast.success('已删除');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败');
    }
  };

  /** 取消收藏 */
  const doUnfavorite = async (poi: PoiCard): Promise<void> => {
    try {
      await toggleFavorite(poi.id, true);
      setFavorites((prev) => prev.filter((x) => x.id !== poi.id));
      toast.success('已取消收藏');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '操作失败');
    }
  };

  /** 选择头像：压缩 → 上传对象存储 → 刷新用户态 */
  const onPickAvatar = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('请选择图片文件');
      return;
    }
    setAvatarBusy(true);
    try {
      const compressed = await compressAvatar(file);
      await uploadAvatar(compressed);
      props.onUserChanged?.();
      toast.success('头像已更新');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '头像上传失败');
    } finally {
      setAvatarBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <header className="safe-top shrink-0 px-4 pb-2 pt-3">
        <h1 className="text-[20px] font-extrabold tracking-tight text-ink">我的</h1>
      </header>

      <PullToRefresh className="min-h-0 flex-1" onRefresh={load}>
        <div className="space-y-3 px-4 pb-28 pt-1">
          {/* 积分 / 等级卡片（头像可点击更换） */}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPickAvatar(e)} />
          <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-mint to-mint-deep p-3.5 text-white shadow-[0_6px_20px_rgba(16,185,129,0.25)]">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={avatarBusy}
              aria-label="更换头像"
              className="tap-highlight-none relative shrink-0 transition active:scale-95"
            >
              <UserAvatar name={user.nickname} url={user.avatar_url} size="md" />
              <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-ink/70 text-white">
                {avatarBusy ? (
                  <span className="h-2.5 w-2.5 animate-spin rounded-full border border-white/40 border-t-white" />
                ) : (
                  <Camera className="h-2.5 w-2.5" />
                )}
              </span>
            </button>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate text-sm font-bold">
                <span className="truncate">{user.nickname}</span>
                {user.is_demo && (
                  <span className="shrink-0 rounded-full bg-coral/90 px-1.5 py-px text-[9.5px] font-bold">演示账号</span>
                )}
              </p>
              {user.bio && <p className="truncate text-[11px] text-white/80">{user.bio}</p>}
              <p className="mt-0.5 flex items-center gap-2 text-[11px] text-white/85">
                <span className="inline-flex items-center gap-0.5 font-bold">
                  <Star className="h-3 w-3" /> 积分 {points}
                </span>
                <span className="rounded-full bg-white/20 px-1.5 py-px text-[10px] font-bold">Lv.{level}</span>
              </p>
              <div className="mt-1.5">
                <div className="flex items-center justify-between gap-2 text-[9.5px] text-white/80">
                  <span className="truncate">{points < 0 ? '积分已为负，发起受限' : `距 Lv.${level + 1} 还差 ${nextLevelGap} 分`}</span>
                  <button
                    type="button"
                    onClick={() => setShowLevelRules((v) => !v)}
                    className="tap-highlight-none flex shrink-0 items-center gap-0.5 font-bold underline decoration-white/40 underline-offset-2"
                  >
                    积分规则
                    <ChevronDown className={cn('h-3 w-3 transition-transform', showLevelRules && 'rotate-180')} />
                  </button>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/25">
                  <div className="h-full rounded-full bg-white transition-all duration-500" style={{ width: `${progressPct}%` }} />
                </div>
              </div>
              {showLevelRules && (
                <div className="mt-2 space-y-1 rounded-xl bg-white/12 px-3 py-2 text-[10.5px] leading-relaxed text-white/95">
                  <p>· 每 100 积分升 1 级</p>
                  <p>· 旅行参与者评价你的攻略：好评 +10 · 中评 0 · 差评 -10</p>
                  <p>· 积分低于 0 将 30 天无法发起旅行，到期清零恢复</p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="tap-highlight-none flex shrink-0 items-center gap-1 rounded-full bg-white/20 px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95"
            >
              <UserRoundPen className="h-3.5 w-3.5" /> 编辑资料
            </button>
            {banned && (
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2 py-1 text-[10px] font-bold">
                <ShieldAlert className="h-3 w-3" />
                发起受限至 {new Date(user.create_trip_banned_until!).toLocaleDateString('zh-CN')}
              </span>
            )}
          </div>
          {(user.gender || user.region) && (
            <p className="px-1 text-[11px] text-ink-soft">
              {user.gender === 'male' ? '♂ 男' : user.gender === 'female' ? '♀ 女' : ''}
              {user.gender && user.region ? ' · ' : ''}
              {user.region ? `📍 ${user.region}` : ''}
            </p>
          )}

          {/* 账号与安全 */}
          <h2 className="mb-1.5 px-1 text-[13px] font-bold text-ink">账号与安全</h2>
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 rounded-2xl bg-white px-3.5 py-2.5 shadow-sm shadow-ink/[0.04]">
              <Phone className="h-4 w-4 shrink-0 text-mint-deep" />
              <span className="flex-1 text-xs font-semibold text-ink">{user.phone ? `手机号 ${user.phone}` : '未绑定手机号（发起/参加旅行时绑定）'}</span>
              {user.phone && props.onChangePhone && (
                <button
                  type="button"
                  onClick={props.onChangePhone}
                  className="shrink-0 rounded-full bg-mint/10 px-2.5 py-1 text-[10px] font-bold text-mint-deep transition active:scale-95"
                >
                  修改
                </button>
              )}
            </div>
            {/* 实名认证状态卡片：本轮暂时隐藏（代码保留，realname_required=true 恢复） */}
            {realnameEnabled && (
            <button
              type="button"
              onClick={() => {
                if (!user.real_name_verified) props.onRequireRealname();
              }}
              className={cn(
                'tap-highlight-none flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left transition active:scale-[0.99]',
                user.real_name_verified ? 'bg-mint/8' : 'bg-sun/10',
              )}
            >
              {user.real_name_verified ? (
                <>
                  <BadgeCheck className="h-4 w-4 shrink-0 text-mint-deep" />
                  <span className="flex-1 text-xs font-bold text-mint-deep">
                    已实名 {user.real_name_masked ?? ''}
                    {user.real_name_mock ? '（模拟认证）' : ''}
                  </span>
                  {user.real_name_verified_at && (
                    <span className="text-[10px] text-ink-soft">{new Date(user.real_name_verified_at).toLocaleDateString('zh-CN')}</span>
                  )}
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 shrink-0 text-sun" />
                  <span className="flex-1 text-xs font-bold text-[#92600A]">未实名，发起/参加旅行前需先认证</span>
                  <span className="shrink-0 rounded-full bg-sun px-2.5 py-1 text-[10px] font-bold text-white">去认证</span>
                </>
              )}
            </button>
            )}
            <div className="flex items-center gap-2.5 rounded-2xl bg-sky/8 px-3.5 py-2.5">
              <FileText className="h-4 w-4 shrink-0 text-sky" />
              <span className="flex-1 text-xs font-bold text-ink">
                协议与免责
                {user.agreement_version && (
                  <span className="ml-1.5 font-normal text-[10px] text-ink-soft">
                    {user.agreement_version}
                    {user.agreed_at ? ` · ${new Date(user.agreed_at).toLocaleDateString('zh-CN')} 已同意` : ''}
                  </span>
                )}
              </span>
              <button type="button" onClick={() => setLegalDoc('terms')} className="tap-highlight-none shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-sky transition active:scale-95">
                用户协议
              </button>
              <button type="button" onClick={() => setLegalDoc('disclaimer')} className="tap-highlight-none shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-sky transition active:scale-95">
                免责声明
              </button>
            </div>
          </div>

          {loading ? (
            <ListSkeleton rows={3} />
          ) : (
            <>
              {/* 我的内容：攻略/收藏/评价 收纳为入口卡片，点击进入完整列表 */}
              <section>
                <h2 className="mb-1.5 px-1 text-[13px] font-bold text-ink">我的内容</h2>
                <div className="overflow-hidden rounded-2xl bg-white shadow-sm shadow-ink/[0.04]">
                  <ContentEntry
                    icon={<NotebookPen className="h-4 w-4 shrink-0 text-mint-deep" />}
                    title="我的攻略"
                    count={guides.length}
                    desc="AI 与自定义攻略"
                    onClick={() => setContentSheet('guides')}
                  />
                  <ContentEntry
                    icon={<Heart className="h-4 w-4 shrink-0 text-coral" />}
                    title="我的收藏"
                    count={favorites.length}
                    desc="收藏的游玩点"
                    onClick={() => setContentSheet('favorites')}
                  />
                  <ContentEntry
                    icon={<Star className="h-4 w-4 shrink-0 text-sun" />}
                    title="我的评价"
                    count={reviews.length}
                    desc="对攻略的评价"
                    onClick={() => setContentSheet('reviews')}
                  />
                </div>
              </section>

              <button
                type="button"
                onClick={props.onOpenPermissions}
                className="tap-highlight-none flex w-full items-center gap-2.5 rounded-2xl bg-white px-3.5 py-2.5 text-left shadow-sm shadow-ink/[0.04] transition active:scale-[0.99]"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-mint-deep" />
                <span className="flex-1 text-xs font-semibold text-ink">权限说明</span>
                <span className="text-[10px] text-ink-soft">位置 · 通知 · 手机状态</span>
              </button>

              <button
                type="button"
                onClick={props.onOpenHelp}
                className="tap-highlight-none flex w-full items-center gap-2.5 rounded-2xl bg-white px-3.5 py-2.5 text-left shadow-sm shadow-ink/[0.04] transition active:scale-[0.99]"
              >
                <BookOpen className="h-4 w-4 shrink-0 text-mint-deep" />
                <span className="flex-1 text-xs font-semibold text-ink">使用指南</span>
                <span className="text-[10px] text-ink-soft">快速上手 · 常见问题</span>
              </button>

              <Pressable
                onClick={props.onLogout}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-coral/30 bg-white text-sm font-bold text-coral"
              >
                <LogOut className="h-4 w-4" /> 退出登录
              </Pressable>
              <button
                type="button"
                onClick={props.onDeleteAccount}
                className="mt-1.5 flex h-9 w-full items-center justify-center gap-1 text-[11px] text-ink-soft/70 transition active:scale-95"
              >
                <Trash2 className="h-3.5 w-3.5" /> 注销账号
              </button>
            </>
          )}
        </div>
      </PullToRefresh>

      {legalDoc && <LegalDocSheet open={legalDoc !== null} doc={legalDoc} onClose={() => setLegalDoc(null)} />}
      <ProfileSheet
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        user={user}
        onSaved={() => {
          props.onUserChanged?.();
          toast.success('资料已保存');
        }}
      />
      <EditGuideSheet
        open={editingGuide !== null}
        guide={editingGuide}
        onClose={() => setEditingGuide(null)}
        onSaved={() => void load()}
      />
      <FavoritesToTripSheet
        open={favTripOpen}
        favorites={favorites}
        onClose={() => setFavTripOpen(false)}
        onSaved={() => void load()}
      />
      <MyContentSheet
        open={contentSheet !== null}
        mode={contentSheet ?? 'guides'}
        onClose={() => setContentSheet(null)}
        guides={guides}
        favorites={favorites}
        reviews={reviews}
        onOpenGuide={props.onOpenGuide}
        onOpenPoi={props.onOpenPoi}
        onEditGuide={setEditingGuide}
        onDeleteGuide={(g) => void doDeleteGuide(g)}
        onUnfavorite={(poi) => void doUnfavorite(poi)}
        onOpenFavTrip={() => setFavTripOpen(true)}
      />
    </div>
  );
}
