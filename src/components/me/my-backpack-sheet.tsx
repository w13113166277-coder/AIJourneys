'use client';

import { useCallback, useEffect, useState } from 'react';
import { Backpack, BadgeCheck, CalendarDays, ChevronLeft, FileText, MapPin, MessageCircle, ShieldAlert, ShieldCheck, Star, Trash2, Users, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { LegalDocSheet } from '@/components/legal/legal-doc-sheet';
import { ChatRoom } from '@/components/chat/chat-room';
import { UserAvatar } from '@/components/user/user-avatar';
import {
  deleteMyGuide,
  fetchMyFavorites,
  fetchMyGuides,
  fetchMyTrips,
  leaveTrip,
  reviewTrip,
} from '@/lib/api';
import { formatDateCN, formatDistance, formatGatherTime, type LatLng } from '@/lib/geo';
import { getTab, priceLabel } from '@/lib/poi-categories';
import { useAuthConfig } from '@/hooks/use-auth-config';
import { cn } from '@/lib/utils';
import type { CurrentUser, GuideSummary, MyTripItem, PoiCard, ReviewRatingValue } from '@/lib/types';

interface MyBackpackSheetProps {
  open: boolean;
  userId: number | null;
  user?: CurrentUser | null;
  origin: LatLng | null;
  onClose: () => void;
  onOpenPoi: (poiId: number) => void;
  onChanged: () => void;
  /** 点击「去实名认证」（由父级统一打开实名弹窗） */
  onRequireRealname?: () => void;
}

type TabKey = 'trips' | 'guides' | 'favorites';

const TABS: Array<{ key: TabKey; label: string; emoji: string }> = [
  { key: 'trips', label: '我的行程', emoji: '🧭' },
  { key: 'guides', label: '我的攻略', emoji: '📝' },
  { key: 'favorites', label: '我的收藏', emoji: '💗' },
];

/** 个人中心「我的小背包」：行程 / 攻略 / 收藏 */
export function MyBackpackSheet({ open, userId, user, origin, onClose, onOpenPoi, onChanged, onRequireRealname }: MyBackpackSheetProps) {
  const [tab, setTab] = useState<TabKey>('trips');
  const [trips, setTrips] = useState<MyTripItem[]>([]);
  const [guides, setGuides] = useState<GuideSummary[]>([]);
  const [favorites, setFavorites] = useState<PoiCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'disclaimer' | null>(null);
  const [chatTrip, setChatTrip] = useState<MyTripItem | null>(null);
  const authConfig = useAuthConfig();
  /** 实名认证功能开关：本轮暂时隐藏实名卡片（代码保留，realname_required=true 恢复展示与引导） */
  const realnameEnabled = authConfig?.realname_required === true;

  /** 打开群聊：本地清零未读角标（进入即已读） */
  const openChat = (item: MyTripItem): void => {
    setTrips((prev) => prev.map((t) => (t.trip_id === item.trip_id ? { ...t, unread_count: 0 } : t)));
    setChatTrip(item);
  };

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      if (tab === 'trips') {
        const res = await fetchMyTrips();
        setTrips(res.trips);
      } else if (tab === 'guides') {
        const res = await fetchMyGuides();
        setGuides(res.guides);
      } else {
        const res = await fetchMyFavorites(origin);
        setFavorites(res.items);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [tab, userId, origin]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const doLeaveTrip = async (item: MyTripItem): Promise<void> => {
    try {
      const res = await leaveTrip(item.trip_id);
      toast.success(res.trip_deleted ? '已取消报名（该旅行已解散）' : '已取消报名');
      onChanged();
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '取消失败');
    }
  };

  const doDeleteGuide = async (g: GuideSummary): Promise<void> => {
    try {
      await deleteMyGuide(g.id);
      toast.success('攻略已删除');
      onChanged();
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败');
    }
  };

  /** 提交/修改对旅行关联攻略的评价，成功后本地更新 */
  const doReview = async (item: MyTripItem, rating: ReviewRatingValue): Promise<void> => {
    try {
      const res = await reviewTrip(item.trip_id, rating);
      setTrips((prev) =>
        prev.map((t) =>
          t.trip_id === item.trip_id ? { ...t, my_rating: res.rating, guide_score: res.guide_score } : t,
        ),
      );
      toast.success(rating === 'good' ? '已好评，发起人积分 +10 🎉' : rating === 'bad' ? '已差评，已通知系统扣分' : '已提交中评');
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '评价失败');
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} size="full">
      {chatTrip ? (
        /* ---------- 群聊视图 ---------- */
        <div className="flex min-h-0 flex-1 flex-col px-5 pb-5">
          <button
            type="button"
            onClick={() => {
              setChatTrip(null);
              void load();
            }}
            className="mb-2 flex w-fit items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-ink-soft transition active:scale-95"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> 返回小背包
          </button>
          <ChatRoom tripId={chatTrip.trip_id} currentUserId={userId} title={chatTrip.poi_name} />
        </div>
      ) : (
      <div className="flex min-h-0 flex-1 flex-col px-5 pb-5">
        <h2 className="flex items-center gap-2 pb-3 text-base font-bold text-ink">
          <Backpack className="h-5 w-5 text-mint-deep" /> 我的小背包
        </h2>

        {/* 积分 / 等级卡片 */}
        {user && (
          <div className="mb-3 flex shrink-0 items-center gap-3 rounded-2xl bg-gradient-to-r from-mint to-mint-deep p-3.5 text-white shadow-[0_6px_20px_rgba(16,185,129,0.3)]">
            <UserAvatar name={user.nickname} url={user.avatar_url} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{user.nickname}</p>
              <p className="mt-0.5 flex items-center gap-2 text-[11px] text-white/85">
                <span className="inline-flex items-center gap-0.5 font-bold">
                  <Star className="h-3 w-3" /> 积分 {user.points ?? 0}
                </span>
                <span className="rounded-full bg-white/20 px-1.5 py-px text-[10px] font-bold">
                  Lv.{user.level ?? 0}
                </span>
              </p>
            </div>
            {user.create_trip_banned_until && new Date(user.create_trip_banned_until).getTime() > Date.now() && (
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2 py-1 text-[10px] font-bold">
                <ShieldAlert className="h-3 w-3" />
                发起受限至 {new Date(user.create_trip_banned_until).toLocaleDateString('zh-CN')}
              </span>
            )}
          </div>
        )}

        {/* 实名认证状态卡片：本轮暂时隐藏（代码保留，realname_required=true 恢复） */}
        {user && realnameEnabled && (
          <button
            type="button"
            onClick={() => {
              if (!user.real_name_verified) onRequireRealname?.();
            }}
            className={cn(
              'mb-3 flex w-full shrink-0 items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left transition active:scale-[0.98]',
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
                  <span className="text-[10px] text-ink-soft">
                    {new Date(user.real_name_verified_at).toLocaleDateString('zh-CN')}
                  </span>
                )}
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4 shrink-0 text-sun" />
                <span className="flex-1 text-xs font-bold text-[#92600A]">未完成实名认证，发起/参加旅行前需先认证</span>
                <span className="shrink-0 rounded-full bg-sun px-2.5 py-1 text-[10px] font-bold text-white">去认证</span>
              </>
            )}
          </button>
        )}

        {/* 协议与免责（可查看全文，含已同意版本与时间） */}
        {user && (
          <div className="mb-3 flex shrink-0 items-center gap-2.5 rounded-2xl bg-sky/8 px-3.5 py-2.5">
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
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-sky shadow-sm transition active:scale-95"
            >
              用户协议
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('disclaimer')}
              className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-sky shadow-sm transition active:scale-95"
            >
              免责声明
            </button>
          </div>
        )}

        {/* Tabs */}
        <div className="mb-3 flex shrink-0 gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'h-9 flex-1 rounded-full text-xs font-bold transition active:scale-95',
                tab === t.key ? 'bg-mint text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)]' : 'bg-white text-ink-soft',
              )}
            >
              {t.emoji} {t.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <p className="py-10 text-center text-xs text-ink-soft">加载中…</p>
          ) : tab === 'trips' ? (
            trips.length === 0 ? (
              <Empty text="还没有行程，去发起或参加一个旅行吧" />
            ) : (
              <div className="space-y-2.5">
                {trips.map((item) => (
                  <div key={item.trip_id} className="rounded-2xl bg-white p-3.5">
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => onOpenPoi(item.poi_id)} className="block min-w-0 flex-1 text-left">
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              'flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br text-xl',
                              'from-mint/30 to-mint/50',
                            )}
                          >
                            {item.poi_image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={item.poi_image} alt={item.poi_name} className="h-full w-full object-cover" loading="lazy" />
                            ) : (
                              '🧭'
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-ink">{item.poi_name}</p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
                              <span className="inline-flex items-center gap-0.5">
                                <CalendarDays className="h-3 w-3" /> {formatDateCN(item.depart_date)}
                              </span>
                              <span className="inline-flex items-center gap-0.5">
                                <Users className="h-3 w-3" /> {item.participant_count}/{item.max_people} 人
                              </span>
                              {item.is_creator && (
                                <span className="rounded-full bg-sun/15 px-1.5 py-px font-bold text-sun">我发起的</span>
                              )}
                              {item.trip_status === 'past' && (
                                <span className="rounded-full bg-ink/10 px-1.5 py-px font-semibold text-ink-soft">已结束</span>
                              )}
                            </p>
                            {item.gather_place_name && item.gather_at && (
                              <span className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-mint-deep">
                                <MapPin className="h-3 w-3 shrink-0" />
                                <span className="truncate">集合 {item.gather_place_name}</span>
                                <span className="shrink-0">🕐 {formatGatherTime(item.gather_at)}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => openChat(item)}
                        className="relative flex shrink-0 flex-col items-center gap-0.5 rounded-xl bg-sky/10 px-2.5 py-2 text-[10px] font-bold text-sky transition active:scale-95"
                      >
                        <MessageCircle className="h-4 w-4" /> 群聊
                        {(item.unread_count ?? 0) > 0 && (
                          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[9px] font-bold text-white">
                            {item.unread_count! > 99 ? '99+' : item.unread_count}
                          </span>
                        )}
                      </button>
                    </div>

                    {/* 关联攻略与评价 */}
                    {item.guide_id != null && (
                      <div className="mt-2.5 rounded-xl bg-cream px-3 py-2">
                        <p className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                            📖 {item.guide_title ?? '关联攻略'}
                          </span>
                          {item.guide_score != null && (
                            <span
                              className={cn(
                                'shrink-0 font-bold',
                                item.guide_score > 0 ? 'text-sun' : item.guide_score < 0 ? 'text-coral' : 'text-ink-soft',
                              )}
                            >
                              ⭐ {item.guide_score} 分
                            </span>
                          )}
                        </p>
                        {!item.is_creator && item.trip_status !== 'past' && !item.my_rating && (
                          <p className="mt-1.5 text-[10px] text-ink-soft/80">⏳ 行程结束后可评价这份攻略</p>
                        )}
                        {!item.is_creator && (item.trip_status === 'past' || item.my_rating) && (
                          <div className="mt-2 flex items-center gap-1.5">
                            <span className="text-[10px] text-ink-soft">
                              {item.my_rating ? '我的评价（可改）：' : '这份攻略怎么样？'}
                            </span>
                            {(['good', 'neutral', 'bad'] as const).map((r) => {
                              const active = item.my_rating === r;
                              const meta = { good: '👍 好评', neutral: '😐 中评', bad: '👎 差评' }[r];
                              return (
                                <button
                                  key={r}
                                  type="button"
                                  onClick={() => void doReview(item, r)}
                                  className={cn(
                                    'h-7 rounded-full px-2.5 text-[10px] font-bold transition active:scale-95',
                                    active
                                      ? r === 'good'
                                        ? 'bg-mint text-white'
                                        : r === 'bad'
                                          ? 'bg-coral text-white'
                                          : 'bg-ink/60 text-white'
                                      : 'bg-white text-ink-soft',
                                  )}
                                >
                                  {meta}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {item.trip_status === 'upcoming' && (
                      <button
                        type="button"
                        onClick={() => void doLeaveTrip(item)}
                        className="mt-2.5 h-8 w-full rounded-full bg-ink/5 text-xs font-semibold text-ink-soft transition active:scale-[0.98]"
                      >
                        取消报名
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : tab === 'guides' ? (
            guides.length === 0 ? (
              <Empty text="还没有保存攻略，让 AI 为你生成一份吧" />
            ) : (
              <div className="space-y-2.5">
                {guides.map((g) => (
                  <div key={g.id} className="rounded-2xl bg-white p-3.5">
                    <button type="button" onClick={() => onOpenPoi(g.poi_id)} className="block w-full text-left">
                      <div className="flex items-center gap-2">
                        <p className="min-w-0 flex-1 truncate text-sm font-bold text-ink">{g.title}</p>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold',
                            g.source === 'custom' ? 'bg-sun/15 text-sun' : 'bg-mint/15 text-mint-deep',
                          )}
                        >
                          {g.source === 'custom' ? '✏️ 自定义' : '✨ AI'}
                        </span>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="h-3 w-3" /> {g.poi_name}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <CalendarDays className="h-3 w-3" /> {g.days} 天
                        </span>
                        {g.budget != null && (
                          <span className="inline-flex items-center gap-0.5">
                            <Wallet className="h-3 w-3" /> ¥{g.budget}
                          </span>
                        )}
                        <span
                          className={cn(
                            'inline-flex items-center gap-0.5 font-bold',
                            g.score > 0 ? 'text-sun' : g.score < 0 ? 'text-coral' : 'text-ink-soft',
                          )}
                        >
                          ⭐ {g.score} 分
                        </span>
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void doDeleteGuide(g)}
                      className="mt-2.5 flex h-8 w-full items-center justify-center gap-1 rounded-full bg-ink/5 text-xs font-semibold text-ink-soft transition active:scale-[0.98]"
                    >
                      <Trash2 className="h-3 w-3" /> 删除
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : favorites.length === 0 ? (
            <Empty text="还没有收藏，看到心动的地方就点个小爱心吧" />
          ) : (
            <div className="space-y-2.5">
              {favorites.map((poi) => {
                const tabMeta = getTab(poi.category_tab);
                return (
                  <button
                    key={poi.id}
                    type="button"
                    onClick={() => onOpenPoi(poi.id)}
                    className="flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left transition active:scale-[0.985]"
                  >
                    <div className={cn('flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br text-xl', tabMeta.gradient)}>
                      {poi.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={poi.image} alt={poi.name} className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        tabMeta.emoji
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">{poi.name}</p>
                      <p className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-soft">
                        <span>{poi.city}</span>
                        {poi.distance_km != null && <span>{formatDistance(poi.distance_km)}</span>}
                        <span className="font-bold text-sun">{priceLabel(poi)}</span>
                      </p>
                    </div>
                    <span className="shrink-0 text-base">💗</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
      )}

      {/* 协议全文弹窗 */}
      {legalDoc && <LegalDocSheet open={legalDoc !== null} doc={legalDoc} onClose={() => setLegalDoc(null)} />}
    </BottomSheet>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-white px-6 py-12 text-center">
      <span className="text-4xl">🎒</span>
      <p className="text-xs text-ink-soft">{text}</p>
    </div>
  );
}
