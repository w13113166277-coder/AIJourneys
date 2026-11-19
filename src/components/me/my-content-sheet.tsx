'use client';

import { Pencil, Route, Trash2 } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Pressable } from '@/components/common/pressable';
import { getTab, priceLabel } from '@/lib/poi-categories';
import { formatDistance } from '@/lib/geo';
import { cn } from '@/lib/utils';
import type { GuideSummary, MyReviewItem, PoiCard, ReviewRatingValue } from '@/lib/types';

export type MyContentMode = 'guides' | 'favorites' | 'reviews';

const RATING_TEXT: Record<ReviewRatingValue, string> = { good: '好评', neutral: '中评', bad: '差评' };
const RATING_BADGE: Record<ReviewRatingValue, string> = {
  good: 'bg-mint/12 text-mint-deep',
  neutral: 'bg-sun/15 text-[#92600A]',
  bad: 'bg-coral/12 text-coral',
};
function formatReviewDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

/**
 * 我的内容列表（攻略 / 收藏 / 评价）全屏弹层。
 * 「我的」页用入口卡片收纳，点击后在这里展示完整列表，避免条目多时页面过长。
 */
export function MyContentSheet(props: {
  open: boolean;
  mode: MyContentMode;
  onClose: () => void;
  guides: GuideSummary[];
  favorites: PoiCard[];
  reviews: MyReviewItem[];
  onOpenGuide: (g: GuideSummary) => void;
  onOpenPoi: (poiId: number) => void;
  onEditGuide: (g: GuideSummary) => void;
  onDeleteGuide: (g: GuideSummary) => void;
  onUnfavorite: (poi: PoiCard) => void;
  onOpenFavTrip: () => void;
}) {
  const { mode } = props;
  const title = mode === 'guides' ? '我的攻略' : mode === 'favorites' ? '我的收藏' : '我的评价';

  return (
    <BottomSheet open={props.open} onClose={props.onClose} title={title} size="full">
      <div className="h-full overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        {mode === 'guides' && (
          <GuideList
            guides={props.guides}
            onOpenGuide={props.onOpenGuide}
            onEditGuide={props.onEditGuide}
            onDeleteGuide={props.onDeleteGuide}
          />
        )}
        {mode === 'favorites' && (
          <FavoriteList
            favorites={props.favorites}
            onOpenPoi={props.onOpenPoi}
            onUnfavorite={props.onUnfavorite}
            onOpenFavTrip={props.onOpenFavTrip}
          />
        )}
        {mode === 'reviews' && <ReviewList reviews={props.reviews} onOpenGuide={props.onOpenGuide} />}
      </div>
    </BottomSheet>
  );
}

function GuideList(props: {
  guides: GuideSummary[];
  onOpenGuide: (g: GuideSummary) => void;
  onEditGuide: (g: GuideSummary) => void;
  onDeleteGuide: (g: GuideSummary) => void;
}) {
  if (props.guides.length === 0) {
    return <EmptyCard text="还没有保存攻略，让 AI 为你生成一份吧" />;
  }
  return (
    <div className="space-y-2">
      {props.guides.map((g) => (
        <div key={g.id} className="flex items-center gap-2 rounded-2xl bg-white p-3 shadow-sm shadow-ink/[0.04]">
          <Pressable onClick={() => props.onOpenGuide(g)} className="min-w-0 flex-1 text-left">
            <p className="truncate text-[13px] font-bold text-ink">
              {g.title}
              {!g.is_public && <span className="ml-1 rounded bg-ink/8 px-1 py-px text-[9px] font-semibold text-ink-soft">私密</span>}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-soft">
              {g.poi_name} · {g.days}天{g.score !== 0 ? ` · ⭐${g.score}` : ''}
              {(g.like_count ?? 0) > 0 ? ` · ❤️${g.like_count}` : ''}
              {(g.comment_count ?? 0) > 0 ? ` · 💬${g.comment_count}` : ''}
            </p>
          </Pressable>
          <IconBtn label="编辑攻略" onClick={() => props.onEditGuide(g)}>
            <Pencil className="h-3.5 w-3.5" />
          </IconBtn>
          <IconBtn label="删除攻略" onClick={() => props.onDeleteGuide(g)}>
            <Trash2 className="h-3.5 w-3.5" />
          </IconBtn>
        </div>
      ))}
    </div>
  );
}

function FavoriteList(props: {
  favorites: PoiCard[];
  onOpenPoi: (poiId: number) => void;
  onUnfavorite: (poi: PoiCard) => void;
  onOpenFavTrip: () => void;
}) {
  if (props.favorites.length === 0) {
    return <EmptyCard text="还没有收藏，看到心动的地方就点个小爱心吧" />;
  }
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={props.onOpenFavTrip}
        className="tap-highlight-none flex w-full items-center justify-center gap-1.5 rounded-2xl bg-mint/12 px-3.5 py-2.5 text-sm font-bold text-mint-deep transition active:scale-[0.99]"
      >
        <Route className="h-4 w-4" /> 一键成行（按收藏规划行程）
      </button>
      {props.favorites.map((poi) => {
        const meta = getTab(poi.category_tab);
        return (
          <div key={poi.id} className="flex w-full items-center gap-3 rounded-2xl bg-white p-2.5">
            <button
              type="button"
              onClick={() => props.onOpenPoi(poi.id)}
              className="tap-highlight-none flex min-w-0 flex-1 items-center gap-3 text-left transition active:scale-[0.99]"
            >
              <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br text-lg', meta.gradient)}>
                {poi.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={poi.image} alt={poi.name} className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  meta.emoji
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold text-ink">{poi.name}</p>
                <p className="mt-0.5 text-[11px] text-ink-soft">
                  {poi.city}
                  {poi.distance_km != null ? ` · ${formatDistance(poi.distance_km)}` : ''} · <span className="font-bold text-sun">{priceLabel(poi)}</span>
                </p>
              </div>
            </button>
            <button
              type="button"
              aria-label="取消收藏"
              onClick={(e) => {
                e.stopPropagation();
                props.onUnfavorite(poi);
              }}
              className="shrink-0 rounded-full p-2 transition active:scale-90"
            >
              💗
            </button>
          </div>
        );
      })}
    </div>
  );
}

function ReviewList(props: { reviews: MyReviewItem[]; onOpenGuide: (g: GuideSummary) => void }) {
  if (props.reviews.length === 0) {
    return <EmptyCard text="还没有评价记录，参加旅行并结束后即可评价攻略" />;
  }
  return (
    <div className="space-y-2">
      {props.reviews.map((r) => (
        <button
          key={r.id}
          type="button"
          onClick={() => props.onOpenGuide({ id: r.guide_id } as GuideSummary)}
          className="tap-highlight-none flex w-full items-center gap-2.5 rounded-2xl bg-white p-3 text-left shadow-sm shadow-ink/[0.04] transition active:scale-[0.99]"
        >
          <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold', RATING_BADGE[r.rating])}>
            {RATING_TEXT[r.rating]}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-bold text-ink">{r.guide_title}</span>
            <span className="mt-0.5 block truncate text-[11px] text-ink-soft">
              {r.poi_name ? `${r.poi_name} · ` : ''}⭐ {r.guide_score}
            </span>
          </span>
          <span className="shrink-0 text-[10px] text-ink-soft/70">{formatReviewDate(r.created_at)}</span>
        </button>
      ))}
    </div>
  );
}

function EmptyCard({ text }: { text: string }) {
  return <p className="rounded-2xl bg-white px-4 py-8 text-center text-xs text-ink-soft">{text}</p>;
}

function IconBtn(props: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className="tap-highlight-none flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink/5 text-ink-soft transition active:scale-90"
      aria-label={props.label}
    >
      {props.children}
    </button>
  );
}
