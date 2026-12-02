'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Camera,
  Clock,
  ExternalLink,
  Heart,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Navigation,
  Share2,
  Sparkles,
  Wallet,
  Wrench,
  ChevronLeft,
} from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { UserAvatar } from '@/components/user/user-avatar';
import { Markdown } from '@/components/guide/markdown';
import { TripComments } from '@/components/trip/trip-comments';
import { ChatRoom } from '@/components/chat/chat-room';
import { TripTools } from '@/components/trip/trip-tools';
import { PhotoNarrateSheet } from '@/components/poi/photo-narrate-sheet';
import { fetchPoiDetail, fetchGuide, sendChatMessage } from '@/lib/api';
import { getTab, priceLabel, CUSTOM_TAB_KEY, CUSTOM_TAB_LABEL } from '@/lib/poi-categories';
import { formatDateCN, formatDateTimeCN, formatDistance, type LatLng } from '@/lib/geo';
import { chinaTodayStr } from '@/lib/date';
import { buildTripShareUrl, shareLink, shareResultToast, applyShareTitle } from '@/lib/share';
import { buildTripCardMessage } from '@/lib/chat-cards';
import { openAmapNavigation } from '@/lib/amap-navigate';
import { useAuthConfig } from '@/hooks/use-auth-config';
import { cn } from '@/lib/utils';
import type { CurrentUser, GuideDetail, GuideSummary, PoiDetail, TripSummary } from '@/lib/types';

interface PoiDetailSheetProps {
  poiId: number | null;
  origin: LatLng | null;
  user: CurrentUser | null;
  onClose: () => void;
  onCreateTrip: (poi: PoiDetail) => void;
  onJoinTrip: (trip: TripSummary, poiName: string) => void;
  onOpenGuideGenerator: (poi: PoiDetail) => void;
  onToggleFavorite: (poi: PoiDetail) => void;
  refreshKey?: number;
  /** 打开时直达指定攻略阅读视图（攻略 tab 跳转用） */
  initialGuideId?: number | null;
  /** 以全屏页面打开攻略详情（底部 Tab 体系下优先）；未传则用抽屉内部视图 */
  onOpenGuideDetail?: (guideId: number) => void;
  /** 以全屏页面打开旅行群聊（底部 Tab 体系下优先）；未传则用抽屉内部视图 */
  onOpenFullChat?: (tripId: number, title: string) => void;
  /** 分享链接落地/发起成功：详情加载后滚动并高亮该旅行卡片 */
  highlightTripId?: number | null;
  /** 信号量：变化时自动打开发起旅行表单（自定义地点创建后） */
  autoOpenCreateSignal?: number;
  /** 未登录时触发登录面板（拍照讲解等需登录的行内动作） */
  onRequireLogin: () => void;
}

type View =
  | { kind: 'detail' }
  | { kind: 'guide'; guide: GuideDetail }
  | { kind: 'comments'; trip: TripSummary }
  | { kind: 'tools'; trip: TripSummary }
  | { kind: 'chat'; trip: TripSummary };

/** 游玩点详情：介绍 / 旅行计划 / 攻略 / 收藏 / 发起与参加 / 留言板 */
export function PoiDetailSheet({
  poiId,
  origin,
  user,
  onClose,
  onCreateTrip,
  onJoinTrip,
  onOpenGuideGenerator,
  onToggleFavorite,
  refreshKey = 0,
  initialGuideId = null,
  onOpenGuideDetail,
  onOpenFullChat,
  highlightTripId = null,
  autoOpenCreateSignal = 0,
  onRequireLogin,
}: PoiDetailSheetProps) {
  const [detail, setDetail] = useState<PoiDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<View>({ kind: 'detail' });
  const [narrateOpen, setNarrateOpen] = useState(false);
  /** 当前高亮的旅行卡片 id（分享落地/发起成功），几秒后取消高亮底色 */
  const [activeTripId, setActiveTripId] = useState<number | null>(null);
  /** 已提示过「目标行程不可加入」的 id（避免同一个链接重复弹 toast） */
  const notifiedMissingTripRef = useRef<number | null>(null);
  const tripCardRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  /** 简介展开/收起（景区介绍常过长，默认折叠避免遮挡「发起旅行」按钮） */
  const [descExpanded, setDescExpanded] = useState(false);

  const open = poiId !== null;

  const load = useCallback(async () => {
    if (poiId === null) return;
    setLoading(true);
    try {
      const d = await fetchPoiDetail(poiId, origin);
      setDetail(d);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '详情加载失败');
      onClose();
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poiId, origin?.lat, origin?.lng, refreshKey]);

  useEffect(() => {
    setView({ kind: 'detail' });
    setDetail(null);
    setDescExpanded(false);
    if (open) void load();
  }, [open, load]);

  // 打开期间将页面标题设为「名称 · AI旅行」：微信内置浏览器转发的卡片标题读取页面 title
  useEffect(() => {
    if (open && detail) applyShareTitle(detail.name);
    else applyShareTitle(null);
    return () => applyShareTitle(null);
  }, [open, detail]);

  // 分享链接落地 / 发起成功：详情加载后滚动并高亮目标旅行卡片
  useEffect(() => {
    if (!open || !highlightTripId || loading || !detail) return;
    const target = detail.trips.find((t) => t.id === highlightTripId);
    if (!target) {
      // 目标行程已被后端过滤（已出发 / 非本人可见的满员行程 / 已不存在）：
      // 旧分享链接落地时给出明确提示，避免用户以为页面坏了或行程莫名其妙消失
      if (notifiedMissingTripRef.current !== highlightTripId) {
        notifiedMissingTripRef.current = highlightTripId;
        toast.info('该行程已结束或已满员，暂不可加入');
      }
      return;
    }
    setActiveTripId(target.id);
    // 等列表渲染完成再滚动
    const timer = window.setTimeout(() => {
      tripCardRefs.current.get(target.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 250);
    const clear = window.setTimeout(() => setActiveTripId(null), 4000);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clear);
    };
  }, [open, highlightTripId, loading, detail]);

  // 外部带攻略 id 打开：详情加载完成后直达攻略阅读视图
  useEffect(() => {
    if (!open || !initialGuideId || loading || !detail) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchGuide(initialGuideId);
        if (!cancelled && res.guide.poi_id === detail.id) {
          setView({ kind: 'guide', guide: res.guide });
        }
      } catch {
        // 攻略不存在或无权限：停留在详情
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, initialGuideId, loading, detail]);

  // 参加/发起/收藏等动作后由父组件递增 refreshKey 触发重新加载

  // 自定义地点创建后：详情加载完成即自动打开「发起旅行」表单
  useEffect(() => {
    if (autoOpenCreateSignal > 0 && detail && !loading && view.kind === 'detail') {
      onCreateTrip(detail);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenCreateSignal, detail, loading]);

  const openGuide = async (g: GuideSummary): Promise<void> => {
    if (onOpenGuideDetail) {
      onOpenGuideDetail(g.id);
      return;
    }
    try {
      const res = await fetchGuide(g.id);
      setView({ kind: 'guide', guide: res.guide });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '攻略加载失败');
    }
  };

  const tab = detail ? getTab(detail.category_tab) : null;

  return (
    <>
    <BottomSheet open={open} onClose={onClose} size="tall">
      <div className="flex min-h-0 flex-1 flex-col">
        {loading || !detail ? (
          <div className="flex flex-1 items-center justify-center">
            <p className="text-sm text-ink-soft">加载中…</p>
          </div>
        ) : view.kind === 'guide' ? (
          /* ---------- 攻略阅读视图 ---------- */
          <div className="flex min-h-0 flex-1 flex-col px-5 pb-5">
            <button
              type="button"
              onClick={() => setView({ kind: 'detail' })}
              className="mb-2 flex w-fit items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-ink-soft transition active:scale-95"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> 返回详情
            </button>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl bg-white p-4">
              <h2 className="mb-1 text-base font-bold text-ink">{view.guide.title}</h2>
              <p className="mb-3 text-xs text-ink-soft">
                {view.guide.author?.nickname ?? '驴友'} · {view.guide.days} 天
                {view.guide.budget != null ? ` · 预算 ¥${view.guide.budget}` : ''}
              </p>
              <Markdown text={view.guide.content} />
            </div>
          </div>
        ) : view.kind === 'comments' ? (
          /* ---------- 留言板视图 ---------- */
          <div className="flex min-h-0 flex-1 flex-col px-5 pb-5">
            <button
              type="button"
              onClick={() => setView({ kind: 'detail' })}
              className="mb-2 flex w-fit items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-ink-soft transition active:scale-95"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> 返回详情
            </button>
            <p className="pb-2 text-sm font-bold text-ink">
              搭子留言板 · {formatDateCN(view.trip.depart_date)} 出发
            </p>
            <TripComments tripId={view.trip.id} />
          </div>
        ) : view.kind === 'tools' ? (
          /* ---------- 旅行工具（AA/清单/预算） ---------- */
          <div className="flex min-h-0 flex-1 flex-col px-5 pb-5">
            <button
              type="button"
              onClick={() => setView({ kind: 'detail' })}
              className="mb-2 flex w-fit items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-ink-soft transition active:scale-95"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> 返回详情
            </button>
            <p className="pb-2 text-sm font-bold text-ink">
              旅行工具箱 · {formatDateCN(view.trip.depart_date)} 出发
            </p>
            <div className="min-h-0 flex-1">
              <TripTools
                tripId={view.trip.id}
                currentUserId={user?.id ?? 0}
                initialBudget={view.trip.budget ?? null}
              />
            </div>
          </div>
        ) : view.kind === 'chat' ? (
          /* ---------- 群聊视图 ---------- */
          <div className="flex min-h-0 flex-1 flex-col px-5 pb-5">
            <button
              type="button"
              onClick={() => setView({ kind: 'detail' })}
              className="mb-2 flex w-fit items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-ink-soft transition active:scale-95"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> 返回详情
            </button>
            <ChatRoom
              tripId={view.trip.id}
              currentUserId={user?.id ?? null}
              title={detail.name}
              onLeftTrip={() => {
                // 退出/解散后回详情并刷新（旅行卡片将消失或更新）
                setView({ kind: 'detail' });
                void load();
              }}
              onOpenCard={(card) => {
                if (card.kind === 'trip') {
                  const t = detail.trips.find((x) => x.id === card.trip_id);
                  if (t) {
                    setView({ kind: 'detail' });
                    setActiveTripId(t.id);
                  } else {
                    // 跨游玩点的旅行卡片：走站内落地链接（由首页解析打开详情）
                    window.location.href = `/${card.url}`;
                  }
                  return;
                }
                if (card.kind === 'guide' && card.guide_id != null) {
                  if (onOpenGuideDetail) {
                    onOpenGuideDetail(card.guide_id);
                    return;
                  }
                  void (async () => {
                    try {
                      const res = await fetchGuide(card.guide_id as number);
                      setView({ kind: 'guide', guide: res.guide });
                    } catch {
                      toast.error('攻略加载失败');
                    }
                  })();
                }
              }}
            />
          </div>
        ) : (
          /* ---------- 详情主视图 ---------- */
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {/* 封面 */}
              <div className={cn('relative h-44 w-full overflow-hidden bg-gradient-to-br', tab?.gradient)}>
                {detail.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={detail.image} alt={detail.name} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-6xl">
                    {detail.category_tab === CUSTOM_TAB_KEY ? '📍' : tab?.emoji}
                  </span>
                )}
                <button
                  type="button"
                  aria-label="收藏"
                  onClick={() => onToggleFavorite(detail)}
                  className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-md transition active:scale-110"
                >
                  <Heart className={cn('h-5 w-5 text-ink-soft/60', detail.favorited && 'fill-coral text-coral')} />
                </button>
              </div>

              <div className="space-y-4 px-5 py-4">
                {/* 标题区 */}
                <div>
                  <h2 className="text-xl font-bold text-ink">{detail.name}</h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                    <span
                      className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
                      style={{ background: tab?.color }}
                    >
                      {detail.category_tab === CUSTOM_TAB_KEY ? '📍 ' : `${tab?.emoji ?? ''} `}
                      {detail.category_tab === CUSTOM_TAB_KEY ? CUSTOM_TAB_LABEL : detail.category_tab}
                    </span>
                    <span className="inline-flex items-center gap-0.5">
                      <MapPin className="h-3 w-3" />
                      {detail.city}
                      {detail.distance_km != null ? ` · ${formatDistance(detail.distance_km)}` : ''}
                    </span>
                    {detail.category_tab !== CUSTOM_TAB_KEY && (
                      <span className="font-bold text-sun">{priceLabel(detail)}</span>
                    )}
                  </div>
                  {detail.address && <p className="mt-1.5 text-xs text-ink-soft">{detail.address}</p>}
                  {detail.lat != null && detail.lng != null && (
                    <button
                      type="button"
                      onClick={() => openAmapNavigation({ name: detail.name, lat: detail.lat!, lng: detail.lng! })}
                      className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-sky transition active:scale-95"
                    >
                      <Navigation className="h-3.5 w-3.5" /> 导航
                    </button>
                  )}
                </div>

                {detail.description && (
                  <div className="rounded-2xl bg-white p-3.5">
                    <p className={`text-[13px] leading-relaxed text-ink-soft ${descExpanded ? '' : 'line-clamp-3'}`}>
                      {detail.description}
                    </p>
                    {detail.description.length > 90 && (
                      <button
                        type="button"
                        onClick={() => setDescExpanded((v) => !v)}
                        className="mt-1.5 text-xs font-bold text-mint-deep transition active:scale-95"
                      >
                        {descExpanded ? '收起' : '展开全文'}
                      </button>
                    )}
                  </div>
                )}

                {detail.jump_url && (
                  <a
                    href={detail.jump_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-sun/10 text-sm font-bold text-sun transition active:scale-[0.98]"
                  >
                    查看详情 / 实时票价 <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}

                {/* 旅行计划 */}
                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-[15px] font-bold text-ink">一起去这里</h3>
                    <button
                      type="button"
                      onClick={() => onCreateTrip(detail)}
                      className="rounded-full bg-mint/10 px-3 py-1 text-xs font-bold text-mint-deep transition active:scale-95"
                    >
                      + 发起旅行
                    </button>
                  </div>
                  {detail.trips.length === 0 ? (
                    <p className="rounded-2xl bg-white px-4 py-5 text-center text-xs text-ink-soft">
                      还没有人发起，要不要你先来？
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {detail.trips.map((trip) => (
                        <TripRow
                          key={trip.id}
                          trip={trip}
                          user={user}
                          highlighted={activeTripId === trip.id}
                          cardRef={(el) => {
                            if (el) tripCardRefs.current.set(trip.id, el);
                            else tripCardRefs.current.delete(trip.id);
                          }}
                          poiName={detail.name}
                          poiImage={detail.image}
                          onJoin={() => onJoinTrip(trip, detail.name)}
                          onOpenComments={() => setView({ kind: 'comments', trip })}
                          onOpenTools={() => setView({ kind: 'tools', trip })}
                          onOpenChat={() =>
                            onOpenFullChat
                              ? onOpenFullChat(trip.id, detail.name)
                              : setView({ kind: 'chat', trip })
                          }
                        />
                      ))}
                    </div>
                  )}
                </section>

                {/* 攻略 */}
                <section className="pb-2">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-[15px] font-bold text-ink">旅行攻略</h3>
                    <button
                      type="button"
                      onClick={() => onOpenGuideGenerator(detail)}
                      className="flex items-center gap-1 rounded-full bg-sun/10 px-3 py-1 text-xs font-bold text-sun transition active:scale-95"
                    >
                      <Sparkles className="h-3 w-3" /> AI 生成
                    </button>
                  </div>
                  {detail.guides.length === 0 ? (
                    <p className="rounded-2xl bg-white px-4 py-5 text-center text-xs text-ink-soft">
                      还没有攻略，让 AI 为你生成一份吧
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {detail.guides.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => void openGuide(g)}
                          className="w-full rounded-2xl bg-white p-3.5 text-left transition active:scale-[0.985]"
                        >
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
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
                            <span className="inline-flex items-center gap-1">
                              <UserAvatar name={g.author?.nickname ?? '友'} url={g.author?.avatar_url ?? null} size="sm" />
                              {g.author?.nickname ?? '驴友'}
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
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>

            {/* 底部 CTA */}
            <div className="flex shrink-0 gap-3 border-t border-ink/5 bg-cream px-5 py-3">
              <button
                type="button"
                onClick={() => setNarrateOpen(true)}
                className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-white text-sm font-bold text-ink transition active:scale-[0.97]"
              >
                <Camera className="h-4 w-4 text-sky" /> 讲解
              </button>
              <button
                type="button"
                onClick={() => onOpenGuideGenerator(detail)}
                className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-white text-sm font-bold text-ink transition active:scale-[0.97]"
              >
                <Sparkles className="h-4 w-4 text-sun" /> AI 攻略
              </button>
              <button
                type="button"
                onClick={() => onCreateTrip(detail)}
                className="h-12 flex-[2] rounded-full bg-gradient-to-r from-mint to-mint-deep text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition active:scale-[0.97]"
              >
                发起旅行
              </button>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
    <PhotoNarrateSheet
      open={narrateOpen}
      poi={detail}
      user={user}
      onClose={() => setNarrateOpen(false)}
      onRequireLogin={onRequireLogin}
    />
    </>
  );
}

/** 单条旅行计划行 */
function TripRow({
  trip,
  user,
  highlighted,
  cardRef,
  poiName,
  poiImage,
  onJoin,
  onOpenComments,
  onOpenTools,
  onOpenChat,
}: {
  trip: TripSummary;
  user: CurrentUser | null;
  highlighted?: boolean;
  cardRef?: (el: HTMLDivElement | null) => void;
  /** 游玩点名称/图片，用于生成分享卡片图文 */
  poiName: string;
  poiImage?: string | null;
  onJoin: () => void;
  onOpenComments: () => void;
  onOpenTools: () => void;
  onOpenChat: () => void;
}) {
  const full = trip.participant_count >= trip.max_people;
  /** 已出发（按北京时间自然日）：即使 status 仍是 open，也不能再报名参加 */
  const ended = trip.depart_date < chinaTodayStr();
  const closed = trip.status === 'closed' || ended;
  const authConfig = useAuthConfig();
  /** 实名认证功能开关：本轮暂时隐藏「已实名」徽章（代码保留，realname_required=true 恢复） */
  const realnameEnabled = authConfig?.realname_required === true;

  /** 分享旅行到微信：系统分享面板优先（可选微信），降级复制链接 */
  const onShare = async (): Promise<void> => {
    const url = buildTripShareUrl({ poiId: trip.poi_id, tripId: trip.id });
    const dateLabel = trip.depart_date.slice(5).replace('-', '月') + '日';
    const result = await shareLink({
      title: `${poiName ?? '旅行'}｜约伴出行`,
      text: `${poiName ?? '目的地'} · ${dateLabel}出发 · ${trip.participant_count}/${trip.max_people}人 · 集合：${trip.gather_place_name}`,
      url,
    });
    const tip = shareResultToast(result);
    if (tip) {
      if (result === 'failed') toast.error(tip);
      else toast.success(tip);
    }
  };

  /** 分享旅行到本行程群聊：以图文卡片消息展示（标题+简介+缩略图） */
  const [sharingToChat, setSharingToChat] = useState(false);
  const onShareToChat = async (): Promise<void> => {
    if (sharingToChat) return;
    setSharingToChat(true);
    try {
      const content = buildTripCardMessage({
        poiId: trip.poi_id,
        tripId: trip.id,
        poiName,
        departDate: trip.depart_date,
        maxPeople: trip.max_people,
        participantCount: trip.participant_count,
        gatherPlace: trip.gather_place_name,
        gatherAt: trip.gather_at,
        creatorName: trip.creator_name,
        image: poiImage ?? null,
      });
      await sendChatMessage(trip.id, content);
      toast.success('已作为图文卡片分享到群聊');
    } catch {
      toast.error('发送失败，请稍后再试');
    } finally {
      setSharingToChat(false);
    }
  };
  return (
    <div
      ref={cardRef}
      className={cn(
        'rounded-2xl bg-white p-3.5 transition-shadow duration-500',
        highlighted ? 'ring-2 ring-mint shadow-[0_0_0_4px_rgba(16,185,129,0.15)]' : '',
      )}
    >
      {/* 头部：日期+发起人（左侧自适应） | 主状态+分享（右侧固定）——窄屏不挤压日期 */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline text-sm font-bold text-ink">
            <span className="shrink-0 whitespace-nowrap">{formatDateCN(trip.depart_date)} 出发</span>
            {trip.title ? <span className="ml-1.5 truncate font-normal text-ink-soft">· {trip.title}</span> : null}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-soft">
            <span>{trip.creator_name} 发起</span>
            <span className="font-semibold text-ink">{trip.participant_count}/{trip.max_people} 人</span>
            {ended && (
              <span className="rounded-full bg-ink/10 px-1.5 py-px text-[10px] font-semibold text-ink-soft">已结束</span>
            )}
            {trip.creator_level != null && (
              <span className="rounded-full bg-mint/15 px-1.5 py-px text-[10px] font-bold text-mint-deep">
                Lv.{trip.creator_level}
              </span>
            )}
            {realnameEnabled && trip.creator_realname_verified === true && (
              <span className="rounded-full bg-sky/15 px-1.5 py-px text-[10px] font-bold text-sky">
                ✅ 已实名
              </span>
            )}
            {trip.guide_score != null && trip.guide_id != null && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-px text-[10px] font-bold',
                  trip.guide_score > 0 ? 'bg-sun/15 text-sun' : trip.guide_score < 0 ? 'bg-coral/15 text-coral' : 'bg-ink/10 text-ink-soft',
                )}
              >
                攻略 ⭐{trip.guide_score}
              </span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {trip.joined ? (
            <span className="flex h-9 items-center rounded-full bg-mint/10 px-3 text-xs font-bold text-mint-deep">
              已参加
            </span>
          ) : (
            <button
              type="button"
              onClick={user ? onJoin : onJoin}
              disabled={full || closed}
              className="h-9 rounded-full bg-mint px-4 text-xs font-bold text-white transition active:scale-95 disabled:bg-ink/15 disabled:text-ink-soft"
            >
              {ended ? '已结束' : closed ? '已截止' : full ? '已满员' : '我要参加'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void onShare()}
            aria-label="分享旅行"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-ink/[0.05] text-ink-soft transition active:scale-95"
          >
            <Share2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      {/* 已参加功能按钮行：独立一行 flex-wrap，窄屏自动换行不溢出 */}
      {trip.joined && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenChat}
            className="flex h-9 items-center gap-1 rounded-full bg-mint/15 px-3 text-xs font-bold text-mint-deep transition active:scale-95"
          >
            <MessagesSquare className="h-3.5 w-3.5" /> 群聊
          </button>
          <button
            type="button"
            onClick={onOpenTools}
            className="flex h-9 items-center gap-1 rounded-full bg-sun/20 px-3 text-xs font-bold text-amber-700 transition active:scale-95"
          >
            <Wrench className="h-3.5 w-3.5" /> 工具箱
          </button>
          <button
            type="button"
            onClick={onOpenComments}
            className="flex h-9 items-center gap-1 rounded-full bg-sky/15 px-3 text-xs font-bold text-sky transition active:scale-95"
          >
            <MessageCircle className="h-3.5 w-3.5" /> 留言
          </button>
          <button
            type="button"
            onClick={() => void onShareToChat()}
            disabled={sharingToChat}
            aria-label="分享旅行到群聊"
            title="以图文卡片发到本群"
            className="flex h-9 items-center gap-1 rounded-full bg-ink/[0.05] px-3 text-xs font-bold text-ink-soft transition active:scale-95 disabled:opacity-50"
          >
            <Share2 className="h-3.5 w-3.5" /> {sharingToChat ? '发送中…' : '发群聊'}
          </button>
        </div>
      )}
      {(trip.gather_place_name || trip.gather_at) && (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-cream px-3 py-2 text-[11px] font-semibold text-ink">
          {trip.gather_place_name && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <MapPin className="h-3 w-3 shrink-0 text-coral" />
              <span className="truncate">{trip.gather_place_name}</span>
            </span>
          )}
          {trip.gather_at && (
            <span className="inline-flex shrink-0 items-center gap-1">
              <Clock className="h-3 w-3 text-sky" />
              {formatDateTimeCN(trip.gather_at)} 集合
            </span>
          )}
        </p>
      )}
      {trip.note && <p className="mt-2 text-xs leading-relaxed text-ink-soft">「{trip.note}」</p>}
      {trip.participants.length > 0 && (
        <div className="mt-2.5 flex items-center">
          <div className="flex -space-x-2">
            {trip.participants.slice(0, 8).map((p) => (
              <span key={p.id} className="rounded-full ring-2 ring-white">
                <UserAvatar name={p.name} url={p.avatar_url} size="sm" />
              </span>
            ))}
          </div>
          {trip.participants.length > 8 && (
            <span className="ml-2 text-[10px] text-ink-soft">等 {trip.participants.length} 人</span>
          )}
        </div>
      )}
    </div>
  );
}
