'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Crosshair, Loader2, MapPin, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import {
  createCustomPoi,
  fetchMapConfig,
  searchPoiCandidates,
  type MapConfig,
} from '@/lib/api';
import type { PoiCandidate, PoiCard } from '@/lib/types';

interface CustomPlaceSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 地图初始中心（当前定位/当前城市） */
  initialCenter?: { lat: number; lng: number } | null;
  /** 创建成功：返回自定义地点，并请求立即打开发起旅行表单 */
  onCreated: (poi: PoiCard) => void;
}

type LoadPhase = 'idle' | 'loading' | 'ready' | 'error';

interface MapPicker {
  destroy: () => void;
  pickAt: (lat: number, lng: number, name: string) => void;
  clearPick: () => void;
}

/**
 * 自定义旅行地：手输地点名称 + 高德地点搜索 + 地图点选。
 * 有坐标（GCJ-02）直接提交；无坐标时由服务端地理编码补全。
 */
export function CustomPlaceSheet({ open, onOpenChange, initialCenter, onCreated }: CustomPlaceSheetProps) {
  const [keyword, setKeyword] = useState('');
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<PoiCandidate[] | null>(null);
  const [mapConfig, setMapConfig] = useState<MapConfig | null>(null);
  const [phase, setPhase] = useState<LoadPhase>('idle');

  const [picked, setPicked] = useState<PoiCandidate | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const mapRef = useRef<HTMLDivElement>(null);
  const mapApiRef = useRef<MapPicker | null>(null);
  const reqSeq = useRef(0);

  // 打开时加载地图配置
  useEffect(() => {
    if (!open || mapConfig) return;
    let on = true;
    fetchMapConfig()
      .then((cfg) => {
        if (on) setMapConfig(cfg.enabled ? cfg : null);
      })
      .catch(() => {
        if (on) setMapConfig(null);
      });
    return () => {
      on = false;
    };
  }, [open, mapConfig]);

  // 挂载/卸载地图
  useEffect(() => {
    if (!open || !mapConfig?.enabled || !mapRef.current) return;
    if (phase !== 'idle') return;
    let cancelled = false;
    setPhase('loading');
    // 动态导入：该包加载时访问 window，顶层 import 会导致 SSR 崩溃
    void (async () => {
      try {
        const AMapLoader = (await import('@amap/amap-jsapi-loader')).default;
        const AMap = await AMapLoader.load({
          key: mapConfig.key as string,
          version: '2.0',
          plugins: ['AMap.Geocoder'],
        });
        if (cancelled || !mapRef.current) return;
        const map = new AMap.Map(mapRef.current, {
          zoom: 14,
          center: [initialCenter?.lng ?? 116.397428, initialCenter?.lat ?? 39.90923],
          viewMode: '2D',
        });
        const geocoder = new AMap.Geocoder({ extensions: 'base' });
        let marker: unknown = null;

        const picker: MapPicker = {
          destroy: () => map.destroy(),
          pickAt(lat, lng, name) {
            if (marker) map.remove([marker]);
            marker = new AMap.Marker({ position: [lng, lat], title: name });
            map.add(marker);
            map.setZoomAndCenter(15, [lng, lat]);
          },
          clearPick() {
            if (marker) {
              map.remove([marker]);
              marker = null;
            }
          },
        };
        mapApiRef.current = picker;

        map.on('click', (e: { lnglat?: { getLng: () => number; getLat: () => number } }) => {
          const lnglat = e.lnglat;
          if (!lnglat) return;
          const lng = lnglat.getLng();
          const lat = lnglat.getLat();
          geocoder.getAddress(
            [lng, lat],
            (status: string, result: { regeocode?: { formattedAddress?: string } }) => {
              const address =
                status === 'complete'
                  ? result.regeocode?.formattedAddress ?? '地图选点'
                  : '地图选点';
              const place: PoiCandidate = {
                name: address,
                address,
                city: '',
                lat,
                lng,
              };
              setPicked(place);
              setKeyword(address);
              setCandidates(null);
              picker.pickAt(lat, lng, address);
            },
          );
        });
        setPhase('ready');
      } catch {
        if (!cancelled) setPhase('error');
      }
    })();
    return () => {
      cancelled = true;
      mapApiRef.current?.destroy();
      mapApiRef.current = null;
      setPhase('idle');
    };
  }, [open, mapConfig, phase, initialCenter]);

  // 关键词搜索（防抖）
  useEffect(() => {
    if (!open) return;
    const kw = keyword.trim();
    if (!kw || picked) {
      setCandidates(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const seq = ++reqSeq.current;
    const t = setTimeout(() => {
      searchPoiCandidates(kw)
        .then((res) => {
          if (seq !== reqSeq.current) return;
          setCandidates(res.configured ? res.results : []);
        })
        .catch(() => {
          if (seq === reqSeq.current) setCandidates([]);
        })
        .finally(() => {
          if (seq === reqSeq.current) setSearching(false);
        });
    }, 350);
    return () => clearTimeout(t);
  }, [keyword, open, picked]);

  function selectCandidate(c: PoiCandidate) {
    setPicked(c);
    setKeyword(c.name);
    setCandidates(null);
    mapApiRef.current?.pickAt(c.lat, c.lng, c.name);
  }

  function clearPick() {
    setPicked(null);
    mapApiRef.current?.clearPick();
  }

  function reset() {
    setKeyword('');
    setCandidates(null);
    setPicked(null);
    setSubmitting(false);
    mapApiRef.current?.clearPick();
  }

  async function handleConfirm() {
    const name = keyword.trim();
    if (!name) {
      toast.error('请填写地点名称');
      return;
    }
    setSubmitting(true);
    try {
      const { poi } = await createCustomPoi({
        name,
        address: picked?.address || null,
        city: picked?.city || null,
        lat: picked?.lat ?? null,
        lng: picked?.lng ?? null,
      });
      reset();
      onOpenChange(false);
      onCreated(poi);
    } catch {
      toast.error('创建失败，请稍后重试');
      setSubmitting(false);
    }
  }

  const showMap = mapConfig?.enabled === true;

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        reset();
        onOpenChange(false);
      }}
      title="自定义旅行地"
    >
      <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pb-3 pt-1">
        <p className="text-xs leading-relaxed text-ink-soft">
          没找到想去的地方？直接输入地点名称，或在地图上点选，用它发起你的专属旅行。
        </p>

        {/* 名称输入 + 已选点 */}
        <div className="rounded-xl border border-ink/10 bg-cream/40 p-2.5">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-mint-deep" />
            <input
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value);
                if (picked) setPicked(null);
              }}
              placeholder="输入地点名称，如：武功山金顶"
              className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft/60"
            />
            {keyword && (
              <button
                type="button"
                aria-label="清空"
                onClick={() => {
                  setKeyword('');
                  clearPick();
                }}
                className="shrink-0 rounded-full p-0.5 text-ink-soft/50 active:scale-90"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {picked && (
            <div className="mt-2 flex items-center justify-between rounded-lg bg-mint/10 px-2 py-1.5">
              <span className="flex min-w-0 items-center gap-1 text-[11px] text-mint-deep">
                <Crosshair className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  已选坐标 {picked.lat.toFixed(5)}, {picked.lng.toFixed(5)}
                </span>
              </span>
              <button
                type="button"
                onClick={clearPick}
                className="shrink-0 text-[11px] font-semibold text-ink-soft active:scale-95"
              >
                重选
              </button>
            </div>
          )}
        </div>

        {/* 搜索候选 */}
        {searching && (
          <div className="flex items-center justify-center gap-2 py-4 text-xs text-ink-soft">
            <Loader2 className="h-4 w-4 animate-spin" /> 搜索地点中…
          </div>
        )}
        {!searching && candidates && candidates.length > 0 && (
          <ul className="max-h-52 space-y-1 overflow-y-auto overscroll-contain">
            {candidates.map((c, i) => (
              <li key={`${c.name}-${i}`}>
                <button
                  type="button"
                  onClick={() => selectCandidate(c)}
                  className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition active:bg-mint/10"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-mint-deep" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">{c.name}</span>
                    {c.address && (
                      <span className="mt-0.5 block truncate text-[11px] text-ink-soft">{c.address}</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {!searching && candidates && candidates.length === 0 && keyword.trim() && (
          <p className="py-2 text-center text-xs text-ink-soft">
            没有搜到该地点，可直接用名称创建，或在下方地图点选
          </p>
        )}

        {/* 地图点选 */}
        {showMap && (
          <div>
            <div className="relative h-36 w-full overflow-hidden rounded-xl border border-ink/10 bg-cream/60">
              <div ref={mapRef} className="h-full w-full" />
              {phase === 'loading' && (
                <div className="absolute inset-0 flex items-center justify-center bg-cream/60 text-xs text-ink-soft">
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> 地图加载中…
                </div>
              )}
              {phase === 'error' && (
                <div className="absolute inset-0 flex items-center justify-center bg-cream/60 px-4 text-center text-xs text-ink-soft">
                  地图加载失败，仍可直接输入名称创建
                </div>
              )}
            </div>
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-ink-soft">
              <Search className="h-3 w-3" /> 点选地图自动识别地址，也可只填名称（系统自动定位）
            </p>
          </div>
        )}
      </div>
      <div className="border-t border-ink/5 bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
        <button
          type="button"
          onClick={() => void handleConfirm()}
          disabled={submitting || !keyword.trim()}
          className="flex w-full items-center justify-center gap-1.5 rounded-full bg-mint py-3 text-sm font-bold text-white shadow-[0_6px_16px_rgba(16,185,129,0.28)] transition active:scale-[0.98] disabled:opacity-40"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {submitting ? '创建中…' : '确认地点并发起旅行'}
        </button>
      </div>
      </div>
    </BottomSheet>
  );
}

export default dynamic(() => Promise.resolve(CustomPlaceSheet), { ssr: false });
