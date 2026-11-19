'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Layers, MapPin, X } from 'lucide-react';
import { MapCanvas } from '@/components/map/map-canvas';
import { ListSkeleton } from '@/components/common/states';
import { POI_TABS } from '@/lib/poi-categories';
import type { LatLng } from '@/lib/geo';
import type { PoiCard } from '@/lib/types';
import { formatDistance } from '@/lib/geo';
import { cn } from '@/lib/utils';

interface OverviewPoi {
  id: number;
  name: string;
  category: string | null;
  category_tab: string;
  city: string;
  address: string | null;
  lat: number;
  lng: number;
  price: number | null;
  price_text: string | null;
  free: boolean | null;
  image: string | null;
  source: string;
  distance: number | null;
}

export interface MapOverviewProps {
  open: boolean;
  city: string | null;
  center: LatLng;
  activeTab: string;
  onTabChange: (tab: string) => void;
  onClose: () => void;
  onOpenPoi: (poiId: number) => void;
}

/**
 * 地图总览：全屏地图展示当前城市推荐点 + 自定义点；
 * 点 marker 弹地点卡片，点卡片进入 poi-detail-sheet。
 */
export function MapOverview({ open, city, center, activeTab, onTabChange, onClose, onOpenPoi }: MapOverviewProps) {
  const [pois, setPois] = useState<OverviewPoi[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const sp = new URLSearchParams();
      if (city) sp.set('city', city);
      if (activeTab && activeTab !== '全部') sp.set('tab', activeTab);
      sp.set('lat', String(center.lat));
      sp.set('lng', String(center.lng));
      const res = await fetch(`/api/pois/overview?${sp.toString()}`);
      const json = (await res.json()) as { pois?: OverviewPoi[]; error?: string };
      if (!res.ok || !json.pois) throw new Error(json.error ?? '加载失败');
      setPois(json.pois);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [city, activeTab, center.lat, center.lng]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) setSelectedId(null);
  }, [open]);

  const mapPlaces = useMemo<PoiCard[]>(
    () =>
      pois.map((p) => ({
        id: p.id,
        poi_id: null,
        name: p.name,
        address: p.address,
        city: p.city,
        category: p.category,
        category_tab: p.source === 'custom' ? 'custom' : p.category_tab,
        description: null,
        lat: p.lat,
        lng: p.lng,
        image: p.image,
        price: p.price,
        price_text: p.price_text,
        jump_url: null,
        poi_level: null,
        free: p.free,
        rank: null,
        distance_km: p.distance ?? undefined,
        source: p.source,
      })),
    [pois],
  );

  const selected = pois.find((p) => p.id === selectedId) ?? null;

  const customCount = pois.filter((p) => p.source === 'custom').length;

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[600] flex flex-col bg-[#eaf4ee]">
      {/* 全屏地图 */}
      <div className="absolute inset-0">
        <MapCanvas
          initialCenter={center}
          userCoords={center}
          places={mapPlaces}
          activeId={selectedId}
          onSelect={(id) => setSelectedId(id)}
          flyTarget={{ lat: center.lat, lng: center.lng, zoom: 12, nonce: 0 }}
          activeTarget={null}
          searchMarker={null}
        />
      </div>

      {/* 顶栏 */}
      <div className="safe-top pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-2 px-4 pt-3">
        <button
          type="button"
          onClick={onClose}
          className="pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/95 shadow-[0_4px_16px_rgba(15,46,34,0.15)] transition active:scale-95"
          aria-label="关闭地图总览"
        >
          <ArrowLeft className="h-5 w-5 text-ink" />
        </button>
        <div className="pointer-events-auto flex min-w-0 flex-1 items-center gap-1.5 rounded-full bg-white/95 py-2 pl-3 pr-3 shadow-[0_4px_16px_rgba(15,46,34,0.12)]">
          <Layers className="h-4 w-4 shrink-0 text-mint-deep" />
          <span className="truncate text-sm font-bold text-ink">
            {city ? `${city} · 地图总览` : '地图总览'}
          </span>
          <span className="ml-auto shrink-0 rounded-full bg-mint/10 px-2 py-0.5 text-[10px] font-bold text-mint-deep">
            {pois.length} 点{customCount > 0 ? ` · ${customCount} 自定义` : ''}
          </span>
        </div>
      </div>

      {/* 加载/错误轻提示 */}
      {loading && (
        <div className="absolute right-4 top-20 z-10 rounded-full bg-white/95 px-3 py-1.5 text-[11px] text-ink-soft shadow">
          点位加载中…
        </div>
      )}
      {error && !loading && (
        <button
          type="button"
          onClick={() => void load()}
          className="absolute right-4 top-20 z-10 rounded-full bg-coral px-3 py-1.5 text-[11px] font-bold text-white shadow"
        >
          加载失败，点击重试
        </button>
      )}

      {/* 分类 tab（地图联动） */}
      <div className="pointer-events-none absolute inset-x-0 top-[calc(env(safe-area-inset-top)+64px)] z-10">
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1">
          {POI_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => onTabChange(t.key)}
              className={cn(
                'pointer-events-auto h-8 shrink-0 rounded-full px-3 text-[11px] font-bold shadow-sm transition active:scale-95',
                activeTab === t.key ? 'bg-mint text-white' : 'bg-white/95 text-ink-soft',
              )}
            >
              {t.emoji} {t.key}
            </button>
          ))}
        </div>
      </div>

      {/* 选中点卡片 */}
      {selected && (
        <div className="pointer-events-auto absolute inset-x-3 bottom-[calc(16px+env(safe-area-inset-bottom))] z-10 animate-[dialogPop_.25s_ease]">
          <div className="overflow-hidden rounded-3xl bg-white shadow-[0_12px_40px_rgba(15,46,34,0.22)]">
            <div className="relative h-28 bg-gradient-to-br from-mint/25 to-cream">
              {selected.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={selected.image} alt={selected.name} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-4xl">
                  {selected.source === 'custom' ? '📍' : '🗺️'}
                </div>
              )}
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur"
                aria-label="关闭卡片"
              >
                <X className="h-4 w-4" />
              </button>
              {selected.source === 'custom' && (
                <span className="absolute left-2.5 top-2.5 rounded-full bg-coral px-2 py-0.5 text-[10px] font-bold text-white">
                  自定义地点
                </span>
              )}
            </div>
            <div className="p-3.5">
              <div className="flex items-start gap-2">
                <h3 className="min-w-0 flex-1 text-[15px] font-extrabold leading-snug text-ink">{selected.name}</h3>
                {selected.free ? (
                  <span className="shrink-0 rounded-full bg-mint/10 px-2 py-0.5 text-[11px] font-bold text-mint-deep">免费</span>
                ) : selected.price_text ? (
                  <span className="shrink-0 text-[12px] font-bold text-amber-600">{selected.price_text}</span>
                ) : null}
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink-soft">
                <MapPin className="mr-0.5 inline h-3 w-3" />
                {selected.address || selected.city}
                {selected.distance != null && <span className="ml-1 text-mint-deep">· 距我 {formatDistance(selected.distance)}</span>}
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPoi(selected.id);
                }}
                className="mt-3 h-9 w-full rounded-full bg-mint text-[13px] font-bold text-white transition active:scale-[0.98]"
              >
                查看详情 / 发起旅行
              </button>
            </div>
          </div>
        </div>
      )}

      {loading && pois.length === 0 && (
        <div className="absolute inset-x-0 top-1/2 z-10 px-8">
          <ListSkeleton rows={2} />
        </div>
      )}

      {!loading && !error && pois.length === 0 && (
        <div className="absolute inset-x-0 top-1/2 z-10 px-10 text-center">
          <p className="rounded-2xl bg-white/90 px-4 py-3 text-xs text-ink-soft shadow">
            当前城市/分类下暂无可展示的地点，切换城市或分类试试
          </p>
        </div>
      )}
    </div>
  );
}
