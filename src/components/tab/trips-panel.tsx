'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, List, MapPin, ScrollText, Users } from 'lucide-react';
import { Star } from 'lucide-react';
import { toast } from 'sonner';
import { fetchMyTrips, fetchOpenTrips, leaveTrip, reviewTrip } from '@/lib/api';
import type { CurrentUser, MyTripItem, OpenTripItem, ReviewRatingValue } from '@/lib/types';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/states';
import { PullToRefresh } from '@/components/common/pull-to-refresh';
import { TripCard } from '@/components/trip/trip-card';
import { TripCalendar } from '@/components/trip/trip-calendar';
import { TripMemorySheet } from '@/components/trip/trip-memory-sheet';
import { cn } from '@/lib/utils';
import { chinaTodayStr } from '@/lib/date';

type ViewMode = 'list' | 'calendar';
type PanelMode = 'mine' | 'plaza';

function daysUntil(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(`${dateStr}T00:00:00`);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

function daysLabel(dateStr: string): string {
  const days = daysUntil(dateStr);
  if (days === 0) return '今天';
  if (days === 1) return '明天';
  return `${days} 天后`;
}

/** 即将出发卡：最近一次未出发的旅行倒计时 */
function UpcomingCard({ item, onOpen }: { item: MyTripItem; onOpen: () => void }): React.ReactElement {
  const days = daysUntil(item.depart_date);
  const today = chinaTodayStr();
  const isToday = item.depart_date === today;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mb-3 flex w-full items-center gap-3 overflow-hidden rounded-2xl bg-gradient-to-r from-mint to-mint-deep p-3.5 text-left text-white shadow-[0_8px_20px_rgba(16,185,129,0.28)] transition active:scale-[0.99]"
    >
      <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-white/20 backdrop-blur">
        <Clock className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-white/80">即将出发</p>
        <p className="truncate text-sm font-extrabold">{item.poi_name}</p>
        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-white/85">
          <MapPin className="h-3 w-3 shrink-0" />
          {item.gather_place_name || item.city} · {item.depart_date}
        </p>
      </div>
      <div className="shrink-0 text-right">
        {isToday ? (
          <p className="text-base font-extrabold">今天!</p>
        ) : (
          <>
            <p className="text-xl leading-none font-extrabold">{days}</p>
            <p className="text-[10px] text-white/85">天后出发</p>
          </>
        )}
      </div>
    </button>
  );
}

/** 约伴广场卡片：跨游玩点的可加入旅行（点整卡跳详情并高亮该旅行） */
function PlazaCard({ item, onOpen }: { item: OpenTripItem; onOpen: () => void }): React.ReactElement {
  const full = item.participant_count >= item.max_people;
  const stateLabel = item.is_creator ? '已发起' : item.joined ? '已参加' : full ? '已满员' : '去参加';
  const stateClass =
    item.is_creator || item.joined || full
      ? 'bg-ink/[0.06] text-ink-soft'
      : 'bg-gradient-to-r from-mint to-mint-deep text-white shadow-[0_4px_12px_rgba(16,185,129,0.25)]';
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'flex w-full items-center gap-3 rounded-2xl border border-ink/5 bg-white p-3 text-left shadow-sm shadow-ink/[0.04] transition active:scale-[0.99]',
        full && 'opacity-75',
      )}
    >
      <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-mint/20 to-sky/20">
        {item.poi_image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.poi_image} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-2xl">🧭</div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="min-w-0 flex-1 truncate text-[14px] font-bold text-ink">{item.poi_name}</p>
          <span className="shrink-0 rounded-full bg-mint/10 px-1.5 py-0.5 text-[10px] font-bold text-mint-deep">
            Lv.{item.creator_level}
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-ink-soft">
          {item.depart_date} · {daysLabel(item.depart_date)}
          {item.budget ? ` · 预算 ¥${item.budget}` : ''}
        </p>
        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-ink-soft">
          <MapPin className="h-3 w-3 shrink-0 text-coral" />
          {item.gather_place_name || '集合点待定'}
          {item.gather_at ? ` · ${item.gather_at.slice(11, 16)}` : ''}
        </p>
        <div className="mt-1.5 flex items-center justify-between">
          <span className="flex min-w-0 items-center gap-1 text-[11px] text-ink-soft">
            <Users className="h-3 w-3 shrink-0" />
            {item.participant_count}/{item.max_people} 人 · <span className="truncate">{item.creator_name}</span>
          </span>
          <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold', stateClass)}>{stateLabel}</span>
        </div>
      </div>
    </button>
  );
}

const RATINGS: { value: ReviewRatingValue; label: string }[] = [
  { value: 'good', label: '👍 好评' },
  { value: 'neutral', label: '😐 中评' },
  { value: 'bad', label: '👎 差评' },
];

export function TripsPanel(props: {
  user: CurrentUser | null;
  onRequireLogin: () => void;
  onOpenPoi: (poiId: number) => void;
  /** 从约伴广场打开：切回首页并高亮指定旅行 */
  onOpenTrip: (poiId: number, tripId: number) => void;
  onOpenChat: (trip: MyTripItem) => void;
  onGoHome: () => void;
  refreshKey?: number;
  /** 首页「找同游」跳转信号：变化时切到约伴广场 */
  plazaSignal?: number;
}) {
  const [mode, setMode] = useState<PanelMode>('mine');
  const [trips, setTrips] = useState<MyTripItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [view, setView] = useState<ViewMode>('list');
  const [memoryTrip, setMemoryTrip] = useState<MyTripItem | null>(null);

  // 约伴广场（公开，未登录也可浏览）
  const [plaza, setPlaza] = useState<OpenTripItem[]>([]);
  const [plazaLoading, setPlazaLoading] = useState(true);
  const [plazaError, setPlazaError] = useState(false);
  const [plazaCity, setPlazaCity] = useState<string | null>(null);
  const [plazaDays, setPlazaDays] = useState<number | null>(null);

  const loadPlaza = useCallback(async () => {
    setPlazaLoading(true);
    setPlazaError(false);
    setPlazaCity(null);
    setPlazaDays(null);
    try {
      const res = await fetchOpenTrips();
      setPlaza(res.items);
    } catch {
      setPlazaError(true);
    } finally {
      setPlazaLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlaza();
  }, [loadPlaza]);

  // 首页「找同游」跳转：切到约伴广场
  useEffect(() => {
    if (props.plazaSignal) setMode('plaza');
  }, [props.plazaSignal]);

  // 约伴广场城市筛选（客户端过滤）
  const plazaCities = useMemo(() => {
    const set = new Set<string>();
    for (const t of plaza) if (t.city) set.add(t.city);
    return [...set];
  }, [plaza]);
  const plazaFiltered = useMemo(() => {
    let list = plaza;
    if (plazaCity) list = list.filter((t) => t.city === plazaCity);
    if (plazaDays != null) list = list.filter((t) => daysUntil(t.depart_date) <= plazaDays);
    // 满员置底，其余按出发日期升序
    return [...list].sort((a, b) => {
      const aFull = a.participant_count >= a.max_people;
      const bFull = b.participant_count >= b.max_people;
      if (aFull !== bFull) return aFull ? 1 : -1;
      return a.depart_date.localeCompare(b.depart_date);
    });
  }, [plaza, plazaCity, plazaDays]);

  /** 最近一次未出发的旅行（按出发日期升序取首条） */
  const upcoming = useMemo(
    () =>
      trips
        .filter((t) => t.trip_status === 'upcoming')
        .sort((a, b) => a.depart_date.localeCompare(b.depart_date))[0] ?? null,
    [trips],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await fetchMyTrips();
      setTrips(res.trips);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (props.user) void load();
  }, [props.user, props.refreshKey, load]);

  const doLeave = async (item: MyTripItem): Promise<void> => {
    if (!window.confirm(item.is_creator ? '你是发起人，退出将解散本次旅行，确定吗？' : '确定取消报名吗？')) return;
    try {
      const res = await leaveTrip(item.trip_id);
      toast.success(item.is_creator ? (res.trip_deleted ? '旅行已解散' : '已退出') : '已取消报名');
      void load();
      void loadPlaza();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '操作失败');
    }
  };

  const doReview = async (item: MyTripItem, rating: ReviewRatingValue): Promise<void> => {
    if (item.guide_id == null) return;
    try {
      await reviewTrip(item.trip_id, rating);
      toast.success('评价成功');
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '评价失败');
    }
  };

  const mineLoggedOut = mode === 'mine' && !props.user;

  return (
    <div className="flex h-full flex-col">
      <header className="safe-top shrink-0 px-4 pb-2 pt-3">
        <div className="flex items-center justify-between">
          <h1 className="text-[20px] font-extrabold tracking-tight text-ink">行程</h1>
          {mode === 'mine' && props.user && (
            <div className="flex items-center gap-1 rounded-full bg-white p-0.5 shadow-sm">
              <button
                type="button"
                onClick={() => setView('list')}
                className={cn(
                  'flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition',
                  view === 'list' ? 'bg-mint text-white' : 'text-ink-soft',
                )}
              >
                <List className="h-3.5 w-3.5" /> 列表
              </button>
              <button
                type="button"
                onClick={() => setView('calendar')}
                className={cn(
                  'flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition',
                  view === 'calendar' ? 'bg-mint text-white' : 'text-ink-soft',
                )}
              >
                <CalendarDays className="h-3.5 w-3.5" /> 日历
              </button>
            </div>
          )}
        </div>
        <div className="mt-2.5 inline-flex rounded-full bg-ink/[0.05] p-1">
          {(
            [
              { key: 'mine', label: '我的行程' },
              { key: 'plaza', label: '约伴广场' },
            ] as const
          ).map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMode(m.key)}
              className={cn(
                'tap-highlight-none rounded-full px-4 py-1.5 text-[13px] font-semibold transition-all active:scale-95',
                mode === m.key ? 'bg-white text-mint-deep shadow-sm' : 'text-ink-soft',
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      </header>

      {mode === 'plaza' ? (
        <PullToRefresh className="min-h-0 flex-1" onRefresh={loadPlaza}>
          <div className="space-y-2.5 px-4 pb-28 pt-1">
            {plazaLoading ? (
              <ListSkeleton rows={4} />
            ) : plazaError ? (
              <ErrorState onRetry={() => void loadPlaza()} />
            ) : plaza.length === 0 ? (
              <EmptyState
                icon="🤝"
                title="还没有人发起旅行"
                desc="去地图挑个好地方，成为第一个发起约伴的人吧"
                actionText="去逛逛"
                onAction={props.onGoHome}
              />
            ) : (
              <>
                <div className="no-scrollbar -mx-4 mb-1 flex gap-1.5 overflow-x-auto px-4">
                  {plazaCities.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setPlazaCity(null)}
                        className={cn(
                          'h-8 shrink-0 rounded-full px-3.5 text-xs font-bold transition active:scale-95',
                          plazaCity === null ? 'bg-mint text-white' : 'bg-white text-ink-soft',
                        )}
                      >
                        全部城市
                      </button>
                      {plazaCities.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setPlazaCity(c)}
                          className={cn(
                            'h-8 shrink-0 rounded-full px-3.5 text-xs font-bold transition active:scale-95',
                            plazaCity === c ? 'bg-mint text-white' : 'bg-white text-ink-soft',
                          )}
                        >
                          {c}
                        </button>
                      ))}
                      <span className="mx-0.5 w-px shrink-0 self-stretch bg-ink/10" />
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setPlazaDays(null)}
                    className={cn(
                      'h-8 shrink-0 rounded-full px-3.5 text-xs font-bold transition active:scale-95',
                      plazaDays === null ? 'bg-mint text-white' : 'bg-white text-ink-soft',
                    )}
                  >
                    全部日期
                  </button>
                  {[7, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setPlazaDays(d)}
                      className={cn(
                        'h-8 shrink-0 rounded-full px-3.5 text-xs font-bold transition active:scale-95',
                        plazaDays === d ? 'bg-mint text-white' : 'bg-white text-ink-soft',
                      )}
                    >
                      {d} 天内
                    </button>
                  ))}
                </div>
                {plazaFiltered.map((item, idx) => (
                  <div key={item.trip_id} className="stagger-item" style={{ animationDelay: `${Math.min(idx, 8) * 40}ms` }}>
                    <PlazaCard item={item} onOpen={() => props.onOpenTrip(item.poi_id, item.trip_id)} />
                  </div>
                ))}
                {plazaFiltered.length === 0 && (plazaCity !== null || plazaDays !== null) && (
                  <p className="py-8 text-center text-xs text-ink-soft">暂无符合条件的约伴，换个筛选试试</p>
                )}
              </>
            )}
          </div>
        </PullToRefresh>
      ) : mineLoggedOut ? (
        <div className="flex-1 overflow-y-auto pb-24">
          <EmptyState
            icon="🧳"
            title="登录后查看行程"
            desc="发起或参加的旅行、集合信息与群聊都在这里"
            actionText="去登录"
            onAction={props.onRequireLogin}
          />
        </div>
      ) : view === 'calendar' ? (
        <PullToRefresh className="min-h-0 flex-1" onRefresh={load}>
          <div className="px-4 pb-28 pt-1">
            <TripCalendar user={props.user} refreshKey={props.refreshKey} onOpenPoi={props.onOpenPoi} />
          </div>
        </PullToRefresh>
      ) : (
        <PullToRefresh className="min-h-0 flex-1" onRefresh={load}>
          <div className="space-y-2.5 px-4 pb-28 pt-1">
            {loading ? (
              <ListSkeleton rows={4} />
            ) : error ? (
              <ErrorState onRetry={() => void load()} />
            ) : trips.length === 0 ? (
              <EmptyState icon="🗺️" title="还没有行程" desc="去地图挑个好地方，发起或参加一次旅行吧" actionText="去逛逛" onAction={props.onGoHome} />
            ) : (
              <>
                {upcoming && <UpcomingCard item={upcoming} onOpen={() => props.onOpenPoi(upcoming.poi_id)} />}
                {trips.map((item) => (
                  <TripCard key={item.trip_id} item={item} onOpenPoi={props.onOpenPoi} onOpenChat={props.onOpenChat}>
                    {item.guide_id != null && (
                      <div className="mt-2.5 rounded-xl bg-cream px-3 py-2">
                        <p className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="min-w-0 flex-1 truncate font-semibold text-ink">📖 {item.guide_title ?? '关联攻略'}</span>
                          {item.guide_score != null && (
                            <span
                              className={cn(
                                'inline-flex shrink-0 items-center gap-0.5 font-bold',
                                item.guide_score > 0 ? 'text-amber-600' : item.guide_score < 0 ? 'text-coral' : 'text-ink-soft',
                              )}
                            >
                              <Star className="h-3 w-3" /> {item.guide_score} 分
                            </span>
                          )}
                        </p>
                        {!item.is_creator && item.trip_status !== 'past' && !item.my_rating && (
                          <p className="mt-1.5 text-[10px] text-ink-soft/80">⏳ 行程结束后可评价这份攻略</p>
                        )}
                        {!item.is_creator && (item.trip_status === 'past' || item.my_rating) && (
                          <div className="mt-2 flex items-center gap-1.5">
                            <span className="text-[10px] text-ink-soft">{item.my_rating ? '我的评价（可改）：' : '这份攻略怎么样？'}</span>
                            {RATINGS.map((r) => {
                              const active = item.my_rating === r.value;
                              return (
                                <button
                                  key={r.value}
                                  type="button"
                                  onClick={() => void doReview(item, r.value)}
                                  className={cn(
                                    'h-7 rounded-full px-2.5 text-[10px] font-bold transition active:scale-95',
                                    active
                                      ? r.value === 'good'
                                        ? 'bg-mint text-white'
                                        : r.value === 'bad'
                                          ? 'bg-coral text-white'
                                          : 'bg-ink/60 text-white'
                                      : 'bg-white text-ink-soft',
                                  )}
                                >
                                  {r.label}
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
                        onClick={() => void doLeave(item)}
                        className="mt-2.5 h-8 w-full rounded-full bg-ink/5 text-xs font-semibold text-ink-soft transition active:scale-[0.98]"
                      >
                        {item.is_creator ? '解散旅行' : '取消报名'}
                      </button>
                    )}
                    {item.trip_status === 'past' && (
                      <button
                        type="button"
                        onClick={() => setMemoryTrip(item)}
                        className="mt-2.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-sun/15 to-mint/15 text-xs font-bold text-mint-deep transition active:scale-[0.98]"
                      >
                        <ScrollText className="h-3.5 w-3.5" /> 生成旅行回忆录
                      </button>
                    )}
                  </TripCard>
                ))}
              </>
            )}
          </div>
        </PullToRefresh>
      )}
      <TripMemorySheet trip={memoryTrip} onClose={() => setMemoryTrip(null)} />
    </div>
  );
}
