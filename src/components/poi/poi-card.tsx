'use client';

import { useState } from 'react';
import { Heart, MapPin, Users } from 'lucide-react';
import type { PoiCard } from '@/lib/types';
import { getTab, priceLabel, CUSTOM_TAB_KEY, tabLabel } from '@/lib/poi-categories';
import { formatDistance } from '@/lib/geo';
import { cn } from '@/lib/utils';

interface PoiCardViewProps {
  poi: PoiCard;
  active: boolean;
  onSelect: (id: number) => void;
  onToggleFavorite?: (poi: PoiCard) => void;
}

/** 推荐游玩点卡片：封面图（懒加载+emoji 占位）、名称、分类、距离、价格、约伴角标、收藏 */
export function PoiCardView({ poi, active, onSelect, onToggleFavorite }: PoiCardViewProps) {
  const tab = getTab(poi.category_tab);
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(poi.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSelect(poi.id);
      }}
      className={cn(
        'flex w-full cursor-pointer gap-3 rounded-2xl bg-white p-3 text-left shadow-[0_2px_12px_rgba(15,46,34,0.06)] transition-all duration-200 active:scale-[0.985]',
        active && 'ring-2 ring-mint shadow-[0_6px_20px_rgba(16,185,129,0.18)]',
      )}
    >
      {/* 封面 */}
      <div className={cn('relative h-[86px] w-[86px] shrink-0 overflow-hidden rounded-xl bg-gradient-to-br', tab.gradient)}>
        {poi.image && !imgFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={poi.image}
            alt={poi.name}
            loading="lazy"
            className="h-full w-full object-cover"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-3xl">{tab.emoji}</span>
        )}
        {poi.free === true && (
          <span className="absolute left-1 top-1 rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-mint-deep">
            免费
          </span>
        )}
      </div>

      {/* 信息 */}
      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate text-[15px] font-bold text-ink">{poi.name}</h3>
            {onToggleFavorite && (
              <button
                type="button"
                aria-label={poi.favorited ? '取消收藏' : '收藏'}
                aria-pressed={poi.favorited}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(poi);
                }}
                className="shrink-0 rounded-full p-2 text-ink-soft/50 transition active:scale-125"
              >
                <Heart
                  className={cn('h-[18px] w-[18px]', poi.favorited && 'fill-coral text-coral')}
                />
              </button>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-soft">
            <span
              className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[10px] font-semibold text-white"
              style={{ background: tab.color }}
            >
              {poi.category_tab === CUSTOM_TAB_KEY ? '📍 ' : `${tab.emoji} `}
              {tabLabel(poi.category_tab)}
            </span>
            {poi.distance_km != null && (
              <span className="inline-flex items-center gap-0.5">
                <MapPin className="h-3 w-3" />
                {formatDistance(poi.distance_km)}
              </span>
            )}
            <span className="truncate">{poi.city}</span>
          </div>
        </div>
        <div className="flex items-center justify-between">
          {poi.category_tab !== CUSTOM_TAB_KEY && (
            <span className="text-[13px] font-bold text-sun">{priceLabel(poi)}</span>
          )}
          {(poi.participant_count ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-mint px-2 py-0.5 text-[11px] font-bold text-white">
              <Users className="h-3 w-3" />
              {poi.participant_count} 人想去
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
