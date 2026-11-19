'use client';

import { MapPinned } from 'lucide-react';
import type { PoiCard } from '@/lib/types';
import { PoiCardView } from './poi-card';

interface PoiListProps {
  pois: PoiCard[];
  loading: boolean;
  error: string | null;
  activeId: number | null;
  refreshed?: boolean;
  onSelect: (id: number) => void;
  onToggleFavorite: (poi: PoiCard) => void;
  onRetry: () => void;
  /** 自定义旅行地入口 */
  onCustomPlace: () => void;
  /** 去哪玩决策助手入口 */
  onDecide: () => void;
}

/** 「自定义旅行地」入口卡片（列表首位） */
function CustomEntryCard({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-2xl border-2 border-dashed border-mint/45 bg-mint/[0.07] p-3 text-left transition-all duration-200 active:scale-[0.985]"
    >
      <span className="flex h-[86px] w-[86px] shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-mint/20 to-mint-deep/15">
        <MapPinned className="h-9 w-9 text-mint-deep" strokeWidth={1.8} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-0.5">
        <span className="text-[15px] font-bold text-mint-deep">自定义旅行地</span>
        <span className="text-xs leading-relaxed text-ink-soft">
          推荐里没找到？点这里输入地点或地图选点，发起你的专属旅行
        </span>
      </span>
      <span className="shrink-0 self-center rounded-full bg-mint px-3 py-1 text-xs font-bold text-white">
        去定义
      </span>
    </button>
  );
}

/** 「去哪玩决策助手」入口横幅（候选 ≥2 时显示） */
function DecideEntryCard({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-2xl bg-gradient-to-r from-sky/[0.12] to-mint/[0.12] px-3.5 py-2.5 text-left ring-1 ring-sky/20 transition-all duration-200 active:scale-[0.985]"
    >
      <span className="text-xl">🤔</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-ink">纠结去哪？AI 帮你选</span>
        <span className="block text-[11px] text-ink-soft">挑 2-4 个候选，一键对比给出推荐</span>
      </span>
      <span className="shrink-0 rounded-full bg-sky px-3 py-1 text-xs font-bold text-white">去对比</span>
    </button>
  );
}

/** 推荐游玩点列表（含骨架 / 空态 / 错误重试） */
export function PoiList({
  pois,
  loading,
  error,
  activeId,
  onSelect,
  onToggleFavorite,
  onRetry,
  onCustomPlace,
  onDecide,
}: PoiListProps) {
  if (loading) {
    return (
      <div className="space-y-3">
        <CustomEntryCard onClick={onCustomPlace} />
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex animate-pulse gap-3 rounded-2xl bg-white p-3">
            <div className="h-[86px] w-[86px] rounded-xl bg-ink/5" />
            <div className="flex-1 space-y-2 py-1">
              <div className="h-4 w-2/3 rounded bg-ink/8" />
              <div className="h-3 w-1/2 rounded bg-ink/5" />
              <div className="h-3 w-1/3 rounded bg-ink/5" />
            </div>
          </div>
        ))}
        <p className="pt-1 text-center text-xs text-ink-soft">正在为你搜罗附近好玩的地方…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3">
        <CustomEntryCard onClick={onCustomPlace} />
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-white px-6 py-10 text-center">
          <span className="text-4xl">🧭</span>
          <p className="text-sm text-ink-soft">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-full bg-mint px-5 py-2 text-sm font-semibold text-white transition active:scale-95"
          >
            再试一次
          </button>
        </div>
      </div>
    );
  }

  if (pois.length === 0) {
    return (
      <div className="space-y-3">
        <CustomEntryCard onClick={onCustomPlace} />
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-white px-6 py-10 text-center">
          <span className="text-4xl">🏕️</span>
          <p className="text-sm font-semibold text-ink">这个分类下暂时没有推荐</p>
          <p className="text-xs leading-relaxed text-ink-soft">
            换个分类看看，或点上方卡片自定义你想去的地方
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <CustomEntryCard onClick={onCustomPlace} />
      {pois.length >= 2 && <DecideEntryCard onClick={onDecide} />}
      {pois.map((poi, idx) => (
        <div key={poi.id} className="stagger-item" style={{ animationDelay: `${Math.min(idx, 8) * 40}ms` }}>
          <PoiCardView
            poi={poi}
            active={poi.id === activeId}
            onSelect={onSelect}
            onToggleFavorite={onToggleFavorite}
          />
        </div>
      ))}
    </div>
  );
}
