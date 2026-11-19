'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Navigation, Search, Sparkles, X } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { fetchMapConfig, recommendGatherCandidates, searchPoiCandidates } from '@/lib/api';
import type { GatherCandidate, PoiCandidate } from '@/lib/types';
import { formatDistance } from '@/lib/geo';
import { toast } from 'sonner';

export interface GatherPoint {
  name: string;
  lat: number;
  lng: number;
}

interface GatherPointPickerProps {
  open: boolean;
  /** 初始地图中心（通常为游玩点坐标，GCJ-02） */
  center: { lat: number; lng: number } | null;
  onSelect: (point: GatherPoint) => void;
  onClose: () => void;
}

/* 高德 JS API 最小类型（仅本组件用到的能力） */
interface AmapMapInstance {
  on: (event: string, handler: (e: { lnglat: { getLng: () => number; getLat: () => number } }) => void) => void;
  setCenter: (center: [number, number]) => void;
  destroy: () => void;
}
interface AmapMarkerInstance {
  setPosition: (pos: [number, number]) => void;
}
interface AmapGeocoderInstance {
  getAddress: (
    location: [number, number],
    cb: (status: string, result: { regeocode?: { formattedAddress?: string } }) => void,
  ) => void;
}
interface AmapNS {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => AmapMapInstance;
  Marker: new (opts: Record<string, unknown>) => AmapMarkerInstance;
  Geocoder: new (opts?: Record<string, unknown>) => AmapGeocoderInstance;
}

/**
 * 集合点选择器：高德 POI 搜索选点 + 地图点击选点（逆地理取名），底部确认。
 * 坐标系 GCJ-02（与全站一致）。
 */
export function GatherPointPicker({ open, center, onSelect, onClose }: GatherPointPickerProps) {
  const [input, setInput] = useState('');
  const [results, setResults] = useState<PoiCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<GatherPoint | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);

  /** 推荐集合点（基于旅行游玩点周边） */
  const [recommend, setRecommend] = useState<GatherCandidate[]>([]);
  const [recommendLoading, setRecommendLoading] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<AmapMapInstance | null>(null);
  const markerRef = useRef<AmapMarkerInstance | null>(null);
  const geocoderRef = useRef<AmapGeocoderInstance | null>(null);
  const seqRef = useRef(0);

  /** 拉取游玩点周边集合点推荐 */
  const loadRecommend = useCallback(async (origin: { lat: number; lng: number }) => {
    setRecommendLoading(true);
    try {
      const res = await recommendGatherCandidates(origin);
      if (res.configured) {
        setRecommend(res.results.slice(0, 8));
      }
    } catch {
      // 推荐失败静默：用户仍可搜索/点图选点
      setRecommend([]);
    } finally {
      setRecommendLoading(false);
    }
  }, []);

  /** 选中一点：移动 marker + 置中 */
  const pickPoint = useCallback((point: GatherPoint) => {
    setPicked(point);
    markerRef.current?.setPosition([point.lng, point.lat]);
    mapRef.current?.setCenter([point.lng, point.lat]);
  }, []);

  // 初始化地图（打开时一次性）
  useEffect(() => {
    if (!open || mapRef.current) return;
    let cancelled = false;
    (async () => {
      try {
        const config = await fetchMapConfig();
        if (!config.enabled || !config.key) {
          if (!cancelled) setMapFailed(true);
          return;
        }
        // 动态导入：该包加载时访问 window，顶层 import 会导致 SSR 崩溃
        const AMapLoader = (await import('@amap/amap-jsapi-loader')).default;
        const AMap = (await AMapLoader.load({
          key: config.key,
          version: '2.0',
          plugins: ['AMap.Geocoder'],
        })) as unknown as AmapNS;
        if (cancelled || !containerRef.current) return;
        const c = center ?? { lat: 30.2741, lng: 120.1551 };
        const map = new AMap.Map(containerRef.current, {
          zoom: 15,
          center: [c.lng, c.lat],
          viewMode: '2D',
          mapStyle: 'amap://styles/macaron',
        });
        mapRef.current = map;
        geocoderRef.current = new AMap.Geocoder({});
        const marker = new AMap.Marker({
          position: [c.lng, c.lat],
          content:
            '<div style="width:34px;height:34px;border-radius:9999px;background:#10B981;color:#fff;display:flex;align-items:center;justify-content:center;font-size:18px;box-shadow:0 4px 10px rgba(16,185,129,.45);border:2px solid #fff;">📍</div>',
          offset: new (AMap as unknown as { Pixel: new (x: number, y: number) => unknown }).Pixel(-17, -17) as never,
        });
        markerRef.current = marker;
        // 点击地图选点：取经纬度 + 逆地理名称
        map.on('click', (e) => {
          const lng = e.lnglat.getLng();
          const lat = e.lnglat.getLat();
          pickPoint({ name: '地图选点中…', lat, lng });
          geocoderRef.current?.getAddress([lng, lat], (status, result) => {
            const addr = status === 'complete' ? result.regeocode?.formattedAddress : undefined;
            setPicked({ name: addr ? addr.slice(0, 60) : `选点 ${lng.toFixed(5)},${lat.toFixed(5)}`, lat, lng });
          });
        });
        if (!cancelled) setMapReady(true);
      } catch {
        if (!cancelled) setMapFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 关闭时销毁地图，避免下次打开容器残留
  useEffect(() => {
    if (!open && mapRef.current) {
      mapRef.current.destroy();
      mapRef.current = null;
      markerRef.current = null;
      geocoderRef.current = null;
      setMapReady(false);
      setPicked(null);
      setInput('');
      setResults([]);
      setRecommend([]);
    }
  }, [open]);

  // 打开时：以旅行游玩点坐标为基准推荐周边集合点
  useEffect(() => {
    if (!open) return;
    if (center) void loadRecommend(center);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 搜索防抖
  useEffect(() => {
    const q = input.trim();
    if (!q) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      const seq = ++seqRef.current;
      searchPoiCandidates(q)
        .then((res) => {
          if (seq !== seqRef.current) return;
          setResults(res.results.slice(0, 6));
        })
        .catch(() => undefined)
        .finally(() => {
          if (seq === seqRef.current) setSearching(false);
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [input]);

  const confirm = () => {
    if (!picked) {
      toast.error('请先搜索或点击地图选择集合点');
      return;
    }
    onSelect(picked);
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="选择集合点" size="full">
      <div className="flex h-full flex-col">
        {/* 搜索框 */}
        <div className="relative px-1 pb-2">
          <div className="flex items-center gap-2 rounded-full bg-white px-4 py-2.5 shadow-sm ring-1 ring-black/5">
            <Search size={16} className="shrink-0 text-ink-soft" />
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="搜索地点，如：武林广场地铁站"
              className="min-h-[28px] flex-1 bg-transparent text-sm outline-none placeholder:text-ink-soft/60"
            />
            {searching ? (
              <Loader2 size={16} className="animate-spin text-mint" />
            ) : input ? (
              <button type="button" onClick={() => setInput('')} aria-label="清空">
                <X size={16} className="text-ink-soft" />
              </button>
            ) : null}
          </div>
          {results.length > 0 ? (
            <div className="absolute inset-x-1 top-full z-10 mt-1 overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-black/5">
              {results.map((r, i) => (
                <button
                  key={`${r.name}-${i}`}
                  type="button"
                  onClick={() => {
                    pickPoint({ name: r.name, lat: r.lat, lng: r.lng });
                    setInput('');
                    setResults([]);
                  }}
                  className="flex w-full items-start gap-2 px-4 py-2.5 text-left hover:bg-cream active:bg-cream"
                >
                  <MapPin size={15} className="mt-0.5 shrink-0 text-mint" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">{r.name}</span>
                    <span className="block truncate text-xs text-ink-soft">{r.city}{r.district ?? ''}{r.address}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* 周边推荐集合点（仅未搜索时展示） */}
        {!input.trim() && (recommendLoading || recommend.length > 0) ? (
          <div className="shrink-0 pb-2">
            <div className="flex items-center gap-1.5 px-1 pb-1.5">
              <Sparkles size={13} className="text-sun" />
              <span className="text-xs font-semibold text-ink-soft">游玩点附近推荐</span>
            </div>
            {recommendLoading ? (
              <div className="flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-[68px] w-44 shrink-0 animate-pulse rounded-2xl bg-white/70 ring-1 ring-black/5" />
                ))}
              </div>
            ) : (
              <div className="flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {recommend.map((r, i) => (
                    <button
                      key={`${r.name}-${i}`}
                      type="button"
                      onClick={() => pickPoint({ name: r.name, lat: r.lat, lng: r.lng })}
                      className={`w-44 shrink-0 rounded-2xl px-3 py-2.5 text-left shadow-sm ring-1 transition active:scale-[0.98] ${
                        picked?.name === r.name
                          ? 'bg-mint/10 ring-mint'
                          : 'bg-white ring-black/5'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <MapPin size={13} className="shrink-0 text-mint" />
                        <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{r.name}</span>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-ink-soft">
                        {r.district ?? ''}{r.address || '周边地点'}
                      </p>
                      {typeof r.distance_m === 'number' ? (
                        <p className="mt-0.5 text-[11px] font-semibold text-mint-deep">
                          距游玩点 {formatDistance(r.distance_m / 1000)}
                        </p>
                      ) : null}
                    </button>
                  ))}
                </div>
            )}
          </div>
        ) : null}

        {/* 地图选点区 */}
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl ring-1 ring-black/5">
          {mapFailed ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#eaf4ee] text-sm text-ink-soft">
              <Navigation size={22} />
              地图暂不可用，请用上方搜索选择集合点
            </div>
          ) : (
            <>
              <div ref={containerRef} className="h-full w-full" />
              {!mapReady ? (
                <div className="absolute inset-0 flex items-center justify-center bg-[#eaf4ee] text-sm text-ink-soft">
                  地图加载中…
                </div>
              ) : null}
              <div className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/90 px-3 py-1 text-xs text-ink-soft shadow">
                点上方推荐，或点击地图选点
              </div>
            </>
          )}
        </div>

        {/* 底部确认条 */}
        <div className="shrink-0 pt-3" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px))' }}>
          <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-black/5">
            <MapPin size={18} className="shrink-0 text-mint" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{picked ? picked.name : '尚未选择集合点'}</p>
              <p className="text-xs text-ink-soft">
                {picked ? `${picked.lat.toFixed(5)}, ${picked.lng.toFixed(5)}` : '搜索或点击地图选择'}
              </p>
            </div>
            <button
              type="button"
              onClick={confirm}
              disabled={!picked}
              className="min-h-[44px] shrink-0 rounded-full bg-mint px-5 text-sm font-semibold text-white transition active:scale-95 disabled:opacity-40"
            >
              确认
            </button>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
