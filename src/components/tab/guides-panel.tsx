'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Footprints, ImagePlus, MapPin, SlidersHorizontal, Sparkles, Star, User, X } from 'lucide-react';
import { toast } from 'sonner';
import { fetchMyGuides, fetchRecommendedGuides } from '@/lib/api';
import type { CurrentUser, GuideFilters, GuideSource, GuideSummary } from '@/lib/types';
import { EmptyState, ErrorState, ListSkeleton, Skeleton } from '@/components/common/states';
import { PullToRefresh } from '@/components/common/pull-to-refresh';
import { Pressable } from '@/components/common/pressable';
import { FilterSheet } from '@/components/common/filter-sheet';
import { UserAvatar } from '@/components/user/user-avatar';
import { InspirationSheet } from '@/components/guide/inspiration-sheet';
import { StoryWalkSheet } from '@/components/guide/story-walk-sheet';
import { PlanChatSheet } from '@/components/guide/plan-chat-sheet';
import { AiCapabilitiesSheet } from '@/components/guide/ai-capabilities-sheet';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 10;

function scoreColor(score: number): string {
  if (score >= 50) return 'bg-sun/15 text-amber-700';
  if (score > 0) return 'bg-mint/12 text-mint-deep';
  if (score < 0) return 'bg-coral/10 text-coral';
  return 'bg-ink/[0.05] text-ink-soft';
}

function GuideCard(props: { guide: GuideSummary; mine?: boolean; onOpen: (g: GuideSummary) => void }) {
  const g = props.guide;
  return (
    <Pressable
      onClick={() => props.onOpen(g)}
      className="flex w-full items-center gap-3 rounded-2xl border border-ink/5 bg-white p-3 text-left shadow-sm shadow-ink/[0.04]"
    >
      <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-mint/20 to-sky/20">
        {g.poi_image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={g.poi_image} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-2xl">🗺️</div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {/* 标题为第一视觉层级，独占一行不再与来源徽章抢宽 */}
        <p className="truncate text-[15px] font-bold leading-snug text-ink">{g.title}</p>
        {/* 地点 · 天数 · 预算 作为次要元信息，图标锚定便于扫读 */}
        <p className="mt-1 flex items-center gap-1 text-xs text-ink-soft">
          <MapPin className="h-3 w-3 shrink-0 text-ink-soft/60" />
          <span className="truncate">
            {g.poi_city ? `${g.poi_city} · ${g.poi_name ?? ''}` : (g.poi_name ?? '游玩点')}
          </span>
          <span className="shrink-0 font-medium text-ink-soft/90">
            {g.days}天{g.budget ? ` · ¥${g.budget}` : ''}
          </span>
        </p>
        {/* 底部：来源徽章 + 作者（左）| 互动数据（右） */}
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <span
              className={cn(
                'inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none',
                g.source === 'ai' ? 'bg-mint/12 text-mint-deep' : 'bg-sky/15 text-sky-700',
              )}
            >
              {g.source === 'ai' ? <Sparkles className="mr-0.5 h-2.5 w-2.5" /> : null}
              {g.source === 'ai' ? 'AI' : '自定义'}
            </span>
            <span className="flex min-w-0 items-center gap-1 truncate text-[11px] text-ink-soft">
              {g.author ? (
                <>
                  <UserAvatar url={g.author.avatar_url} name={g.author.nickname} size="sm" className="h-4 w-4 shrink-0" />
                  <span className="truncate">{g.author.nickname}</span>
                </>
              ) : (
                <>
                  <User className="h-3 w-3 shrink-0" /> <span className="truncate">匿名用户</span>
                </>
              )}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {(g.like_count ?? 0) > 0 && <span className="text-[11px] text-coral">❤️{g.like_count}</span>}
            {(g.comment_count ?? 0) > 0 && <span className="text-[11px] text-sky">💬{g.comment_count}</span>}
            <span className={cn('inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-bold', scoreColor(g.score))}>
              <Star className="h-3 w-3" />
              {g.score}
            </span>
          </span>
        </div>
      </div>
    </Pressable>
  );
}

export function GuidesPanel(props: {
  user: CurrentUser | null;
  /** 用户当前定位/浏览的城市：作为攻略广场的默认筛选城市 */
  city?: string | null;
  onOpenGuide: (guide: GuideSummary) => void;
  onRequireLogin: () => void;
}) {
  const [sub, setSub] = useState<'recommended' | 'mine'>('recommended');
  const [sort, setSort] = useState<'score' | 'likes' | 'latest'>('score');
  const [filters, setFilters] = useState<GuideFilters>({ city: props.city?.trim() || null, days: null, source: null });
  /** 用户手动改过城市筛选后，定位城市的变化不再覆盖用户选择 */
  const cityTouched = useRef(false);
  const [cities, setCities] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [items, setItems] = useState<GuideSummary[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [mine, setMine] = useState<GuideSummary[]>([]);
  const [mineLoading, setMineLoading] = useState(false);
  const [inspirationOpen, setInspirationOpen] = useState(false);
  const [storyWalkOpen, setStoryWalkOpen] = useState(false);
  const [planChatOpen, setPlanChatOpen] = useState(false);
  const [capsOpen, setCapsOpen] = useState(false);
  const mineLoaded = useRef(false);

  const loadRecommended = useCallback(async (p: number, replace: boolean) => {
    if (replace) setLoading(true);
    else setLoadingMore(true);
    setError(false);
    try {
      const res = await fetchRecommendedGuides(p, PAGE_SIZE, sort, filters);
      setItems((prev) => (replace ? res.items : [...prev, ...res.items]));
      setTotal(res.total);
      setPage(res.page);
      setCities(res.cities ?? []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [sort, filters]);

  const activeFilters: Array<{ key: keyof GuideFilters; label: string }> = [];
  if (filters.city) activeFilters.push({ key: 'city', label: filters.city });
  if (filters.days)
    activeFilters.push({ key: 'days', label: filters.days === '4+' ? '4 天以上' : `${filters.days} 天` });
  if (filters.source) activeFilters.push({ key: 'source', label: filters.source === 'ai' ? 'AI 生成' : '自己写' });

  const clearFilter = (key: keyof GuideFilters): void => {
    if (key === 'city') cityTouched.current = true;
    setFilters((prev) => ({ ...prev, [key]: null }));
  };
  const resetFilters = (): void => {
    cityTouched.current = true;
    setFilters({ city: null, days: null, source: null });
  };

  // 定位城市异步到达 / 用户切换浏览城市：默认跟随（手动选过城市后不再覆盖）
  useEffect(() => {
    if (cityTouched.current) return;
    const next = props.city?.trim() || null;
    setFilters((prev) => (prev.city === next ? prev : { ...prev, city: next }));
  }, [props.city]);

  useEffect(() => {
    void loadRecommended(1, true);
  }, [loadRecommended]);

  const loadMine = useCallback(async () => {
    if (!props.user) return;
    setMineLoading(true);
    try {
      const res = await fetchMyGuides();
      setMine(res.guides);
      mineLoaded.current = true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载失败');
    } finally {
      setMineLoading(false);
    }
  }, [props.user]);

  useEffect(() => {
    if (sub === 'mine' && props.user && !mineLoaded.current) void loadMine();
  }, [sub, props.user, loadMine]);

  const hasMore = items.length < total;
  const onScroll = (e: React.UIEvent<HTMLDivElement>): void => {
    if (sub !== 'recommended' || loading || loadingMore || !hasMore) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) {
      void loadRecommended(page + 1, false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <header className="safe-top shrink-0 px-4 pb-2 pt-3">
        <h1 className="text-[20px] font-extrabold tracking-tight text-ink">攻略</h1>
        <div className="mt-2.5 inline-flex rounded-full bg-ink/[0.05] p-1">
          {(['recommended', 'mine'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setSub(k)}
              className={cn(
                'tap-highlight-none rounded-full px-4 py-1.5 text-[13px] font-semibold transition-all active:scale-95',
                sub === k ? 'bg-white text-mint-deep shadow-sm' : 'text-ink-soft',
              )}
            >
              {k === 'recommended' ? '攻略广场' : '我的攻略'}
            </button>
          ))}
        </div>
        {sub === 'recommended' && (
          <>
            <div className="mt-2 flex items-center gap-1.5">
              <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    { key: 'score', label: '评分最高' },
                    { key: 'likes', label: '点赞最多' },
                    { key: 'latest', label: '最新' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setSort(s.key)}
                    className={cn(
                      'tap-highlight-none shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition active:scale-95',
                      sort === s.key ? 'bg-mint/15 text-mint-deep' : 'bg-ink/[0.04] text-ink-soft',
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setFilterOpen(true)}
                className={cn(
                  'tap-highlight-none flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition active:scale-95',
                  activeFilters.length > 0
                    ? 'bg-mint text-white shadow-sm'
                    : 'bg-white text-ink-soft ring-1 ring-ink/5',
                )}
              >
                <SlidersHorizontal className="h-3 w-3" />
                筛选
                {activeFilters.length > 0 && <span className="tabular-nums">{activeFilters.length}</span>}
              </button>
            </div>
            {activeFilters.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {activeFilters.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => clearFilter(f.key)}
                    className="flex items-center gap-1 rounded-full bg-mint/12 px-2 py-0.5 text-[10px] font-semibold text-mint-deep transition active:scale-95"
                  >
                    {f.label}
                    <X className="h-2.5 w-2.5" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[10px] font-semibold text-ink-soft underline-offset-2 hover:underline"
                >
                  清除筛选
                </button>
              </div>
            )}
          </>
        )}
        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            onClick={() => setPlanChatOpen(true)}
            className="flex flex-1 items-center justify-center gap-1 rounded-2xl bg-gradient-to-r from-mint to-sky px-2 py-2 text-[11px] font-bold text-white shadow-sm transition active:scale-[0.98]"
          >
            <Bot className="h-3.5 w-3.5" /> AI 旅行管家
          </button>
          <button
            type="button"
            onClick={() => setInspirationOpen(true)}
            className="flex flex-1 items-center justify-center gap-1 rounded-2xl bg-gradient-to-r from-mint/15 to-sky/15 px-2 py-2 text-[11px] font-bold text-mint-deep transition active:scale-[0.98]"
          >
            <ImagePlus className="h-3.5 w-3.5" /> 灵感图变攻略
          </button>
          <button
            type="button"
            onClick={() => setStoryWalkOpen(true)}
            className="flex flex-1 items-center justify-center gap-1 rounded-2xl bg-gradient-to-r from-sun/15 to-coral/15 px-2 py-2 text-[11px] font-bold text-amber-700 transition active:scale-[0.98]"
          >
            <Footprints className="h-3.5 w-3.5" /> 城市故事漫游
          </button>
        </div>
        <button
          type="button"
          onClick={() => setCapsOpen(true)}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-white px-2 py-2 text-[11px] font-bold text-mint-deep ring-1 ring-mint/20 transition active:scale-[0.98]"
        >
          <Sparkles className="h-3.5 w-3.5" /> 查看全部 AI 玩法（20+）
        </button>
      </header>

      {sub === 'mine' && !props.user ? (
        <div className="flex-1 overflow-y-auto pb-24">
          <EmptyState
            icon="📒"
            title="登录后查看我的攻略"
            desc="保存 AI 生成或自定义的攻略，随时回看行程灵感"
            actionText="去登录"
            onAction={props.onRequireLogin}
          />
        </div>
      ) : sub === 'mine' ? (
        <PullToRefresh className="flex-1" onRefresh={loadMine}>
          <div className="space-y-2.5 px-4 pb-28 pt-1">
            {mineLoading && mine.length === 0 ? (
              <ListSkeleton rows={3} />
            ) : mine.length === 0 ? (
              <EmptyState icon="📝" title="还没有保存攻略" desc="去游玩点详情让 AI 帮你定制一份吧" />
            ) : (
              mine.map((g) => <GuideCard key={g.id} guide={g} mine onOpen={props.onOpenGuide} />)
            )}
          </div>
        </PullToRefresh>
      ) : (
        <PullToRefresh className="flex-1" onRefresh={() => loadRecommended(1, true)} onScroll={onScroll}>
          <div className="space-y-2.5 px-4 pb-28 pt-1">
            {loading ? (
              <ListSkeleton rows={5} />
            ) : error ? (
              <ErrorState onRetry={() => void loadRecommended(1, true)} />
            ) : items.length === 0 ? (
              activeFilters.length > 0 ? (
                <EmptyState
                  icon="🔍"
                  title="没有符合条件的攻略"
                  desc="换个城市、天数或来源再试试"
                  actionText="清除筛选"
                  onAction={resetFilters}
                />
              ) : (
                <EmptyState icon="✨" title="还没有攻略" desc="成为第一个分享攻略的人吧" />
              )
            ) : (
              <>
                {items.map((g, idx) => (
                  <div key={g.id} className="stagger-item" style={{ animationDelay: `${Math.min(idx, 8) * 40}ms` }}>
                    <GuideCard guide={g} onOpen={props.onOpenGuide} />
                  </div>
                ))}
                {loadingMore ? (
                  <div className="space-y-2.5 py-2">
                    <Skeleton className="h-[92px]" />
                    <Skeleton className="h-[92px]" />
                  </div>
                ) : null}
                {!hasMore && items.length > 0 ? (
                  <p className="py-4 text-center text-xs text-ink-soft/70">— 已经到底啦 —</p>
                ) : null}
              </>
            )}
          </div>
        </PullToRefresh>
      )}

      <FilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="筛选攻略"
        groups={[
          {
            key: 'city',
            title: '城市',
            options: cities.map((c) => ({ value: c, label: c })),
            allowCustom: true,
            customPlaceholder: '输入城市名，如 苏州',
          },
          {
            key: 'days',
            title: '天数',
            options: [
              { value: '1', label: '1 天' },
              { value: '2', label: '2 天' },
              { value: '3', label: '3 天' },
              { value: '4+', label: '4 天以上' },
            ],
          },
          {
            key: 'source',
            title: '来源',
            options: [
              { value: 'ai', label: 'AI 生成' },
              { value: 'custom', label: '自己写' },
            ],
          },
        ]}
        value={{ city: filters.city, days: filters.days ? String(filters.days) : null, source: filters.source }}
        onApply={(next) => {
          if ((next.city || null) !== filters.city) cityTouched.current = true;
          setFilters({
            city: next.city || null,
            days: (next.days as GuideFilters['days']) || null,
            source: (next.source as GuideSource) || null,
          });
        }}
      />
      <InspirationSheet
        open={inspirationOpen}
        user={props.user}
        onClose={() => setInspirationOpen(false)}
        onRequireLogin={props.onRequireLogin}
        onSaved={() => {
          mineLoaded.current = false;
          if (sub === 'mine') void loadMine();
        }}
      />
      <StoryWalkSheet
        open={storyWalkOpen}
        user={props.user}
        onClose={() => setStoryWalkOpen(false)}
        onRequireLogin={props.onRequireLogin}
        onSaved={() => {
          mineLoaded.current = false;
          if (sub === 'mine') void loadMine();
        }}
      />
      <PlanChatSheet
        open={planChatOpen}
        user={props.user}
        onClose={() => setPlanChatOpen(false)}
        onRequireLogin={props.onRequireLogin}
        onSaved={() => {
          mineLoaded.current = false;
          if (sub === 'mine') void loadMine();
        }}
      />
      <AiCapabilitiesSheet
        open={capsOpen}
        onClose={() => setCapsOpen(false)}
        onLaunch={(a) => {
          setCapsOpen(false);
          if (a === 'plan-chat') setPlanChatOpen(true);
          else if (a === 'inspiration') setInspirationOpen(true);
          else setStoryWalkOpen(true);
        }}
      />
    </div>
  );
}
