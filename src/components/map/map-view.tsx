'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import AMapLoader from '@amap/amap-jsapi-loader';
import { getTab } from '@/lib/poi-categories';
import type { LatLng } from '@/lib/geo';
import type { PoiCard } from '@/lib/types';
import { fetchMapConfig, type MapConfig } from '@/lib/api';

export interface FlyTarget {
  lat: number;
  lng: number;
  zoom?: number;
  nonce: number;
}

// ---- 高德 JS API 最小类型声明（loader 返回 any，这里只声明实际用到的能力） ----
interface PixelInstance {
  __brand?: 'pixel';
}
interface PixelCtor {
  new (x: number, y: number): PixelInstance;
}
interface LngLatInstance {
  __brand?: 'lnglat';
}
interface LngLatCtor {
  new (lng: number, lat: number): LngLatInstance;
}
interface MarkerInstance {
  on: (event: string, fn: () => void) => void;
}
interface MarkerCtor {
  new (opts: Record<string, unknown>): MarkerInstance;
}
interface CircleCtor {
  new (opts: Record<string, unknown>): unknown;
}
interface MapInstance {
  add: (overlay: unknown) => void;
  remove: (overlays: unknown[]) => void;
  setZoomAndCenter: (zoom: number, center: [number, number], immediately?: boolean, duration?: number) => void;
  destroy: () => void;
}
interface MapCtor {
  new (el: HTMLElement, opts: Record<string, unknown>): MapInstance;
}
interface AmapNS {
  Map: MapCtor;
  Marker: MarkerCtor;
  Pixel: PixelCtor;
  LngLat: LngLatCtor;
  Circle: CircleCtor;
}

type LoadPhase = 'loading' | 'ready' | 'error';

/** 搜索定位的中心点（地图上显示珊瑚色地名 pin） */
export interface SearchMarker {
  lat: number;
  lng: number;
  name: string;
}

export interface MapViewProps {
  initialCenter: LatLng;
  userCoords: LatLng;
  places: PoiCard[];
  activeId: number | null;
  onSelect: (id: number) => void;
  flyTarget: FlyTarget;
  activeTarget: FlyTarget | null;
  searchMarker?: SearchMarker | null;
}

export type { LatLng };

function pinHtml(place: PoiCard, active: boolean): string {
  const meta = getTab(place.category_tab);
  const count = place.participant_count ?? 0;
  const badge = count > 0 ? `<span class="pin-count">${count > 99 ? '99+' : count}</span>` : '';
  // 用户自定义点：珊瑚色 + 📍，与推荐点明显区分
  if (place.source === 'custom' || place.category_tab === 'custom') {
    return `<div class="place-pin${active ? ' is-active' : ''}"><div class="pin-body" style="background:#F26B5E;box-shadow:0 0 0 2px rgba(242,107,94,.25)"><span class="pin-emoji">📍</span></div>${badge}</div>`;
  }
  return `<div class="place-pin${active ? ' is-active' : ''}"><div class="pin-body" style="background:${meta.color}"><span class="pin-emoji">${meta.emoji}</span></div>${badge}</div>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[ch] ?? ch;
  });
}

export function MapView({
  initialCenter,
  userCoords,
  places,
  activeId,
  onSelect,
  flyTarget,
  activeTarget,
  searchMarker = null,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapInstance | null>(null);
  const AMapRef = useRef<AmapNS | null>(null);
  const markerRef = useRef<Map<number, MarkerInstance>>(new Map());
  const userMarkerRef = useRef<unknown | null>(null);
  const userCircleRef = useRef<unknown | null>(null);
  const searchMarkerRef = useRef<unknown | null>(null);
  const [phase, setPhase] = useState<LoadPhase>('loading');
  const [mapConfig, setMapConfig] = useState<MapConfig | null>(null);

  const initialCenterRef = useRef(initialCenter);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // 1) 拉取地图配置并初始化地图
  useEffect(() => {
    let cancelled = false;
    async function init(): Promise<void> {
      let config: MapConfig;
      try {
        config = await fetchMapConfig();
      } catch {
        if (!cancelled) setPhase('error');
        return;
      }
      if (cancelled) return;
      setMapConfig(config);
      if (!config.enabled || !config.key) {
        setPhase('error');
        return;
      }
      try {
        const win = window as unknown as { _AMapSecurityConfig?: { securityJsCode: string } };
        if (config.securityCode) win._AMapSecurityConfig = { securityJsCode: config.securityCode };
        const AMap = (await AMapLoader.load({
          key: config.key,
          version: '2.0',
          plugins: ['AMap.Scale'],
        })) as unknown as AmapNS;
        if (cancelled) return;
        AMapRef.current = AMap;
        const c = initialCenterRef.current;
        const map = new AMap.Map(containerRef.current as HTMLElement, {
          zoom: 14,
          center: [c.lng, c.lat],
          viewMode: '2D',
          mapStyle: 'amap://styles/macaron',
          zoomControl: false,
          attributionPosition: 'RB',
        });
        mapRef.current = map;
        setPhase('ready');
      } catch (e) {
        console.error('[amap init]', e);
        if (!cancelled) setPhase('error');
      }
    }
    void init();
    return () => {
      cancelled = true;
      mapRef.current?.destroy();
      mapRef.current = null;
    };
  }, []);

  // 2) 用户位置标记
  useEffect(() => {
    const AMap = AMapRef.current;
    const map = mapRef.current;
    if (phase !== 'ready' || !AMap || !map) return;

    if (userCircleRef.current) {
      map.remove([userCircleRef.current]);
      userCircleRef.current = null;
    }
    if (userMarkerRef.current) {
      map.remove([userMarkerRef.current]);
      userMarkerRef.current = null;
    }
    userCircleRef.current = new AMap.Circle({
      center: new AMap.LngLat(userCoords.lng, userCoords.lat),
      radius: 120,
      strokeColor: '#0EA5E9',
      strokeOpacity: 0.25,
      strokeWeight: 1,
      fillColor: '#38BDF8',
      fillOpacity: 0.12,
      zIndex: 50,
    });
    userMarkerRef.current = new AMap.Marker({
      position: [userCoords.lng, userCoords.lat],
      content: '<div class="user-marker"><span class="pulse"></span><span class="dot"></span></div>',
      offset: new AMap.Pixel(-10, -10),
      zIndex: 200,
      clickable: false,
    });
    map.add(userCircleRef.current);
    map.add(userMarkerRef.current);
  }, [phase, userCoords]);

  // 3) 地点标记（数据或选中态变化时全量重建，保证数量角标最新）
  const placesKey = useMemo(
    () => places.map((p) => `${p.id}:${p.participant_count ?? 0}:${p.id === activeId ? 1 : 0}`).join('|'),
    [places, activeId],
  );

  useEffect(() => {
    const AMap = AMapRef.current;
    const map = mapRef.current;
    if (phase !== 'ready' || !AMap || !map) return;

    const oldMarkers = [...markerRef.current.values()];
    if (oldMarkers.length > 0) map.remove(oldMarkers);
    markerRef.current.clear();

    for (const place of places) {
      if (place.lat == null || place.lng == null) continue;
      const marker = new AMap.Marker({
        position: [place.lng, place.lat],
        content: pinHtml(place, place.id === activeId),
        offset: new AMap.Pixel(-20, -46),
        zIndex: place.id === activeId ? 120 : 100,
      });
      marker.on('click', () => onSelectRef.current(place.id));
      map.add(marker);
      markerRef.current.set(place.id, marker);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, placesKey]);

  // 3.5) 搜索定位中心标记（珊瑚色地名 pin，锚点在 badge 底部中心）
  useEffect(() => {
    const AMap = AMapRef.current;
    const map = mapRef.current;
    if (phase !== 'ready' || !AMap || !map) return;

    if (searchMarkerRef.current) {
      map.remove([searchMarkerRef.current]);
      searchMarkerRef.current = null;
    }
    if (searchMarker) {
      searchMarkerRef.current = new AMap.Marker({
        position: [searchMarker.lng, searchMarker.lat],
        content: `<div class="search-pin"><div class="search-pin-badge">📍 ${escapeHtml(searchMarker.name)}</div><div class="search-pin-arrow"></div></div>`,
        offset: new AMap.Pixel(0, 0),
        zIndex: 150,
        clickable: false,
      });
      map.add(searchMarkerRef.current);
    }
  }, [phase, searchMarker]);

  // 4) 定位飞行
  useEffect(() => {
    const map = mapRef.current;
    if (phase !== 'ready' || !map || flyTarget.nonce === 0) return;
    map.setZoomAndCenter(flyTarget.zoom ?? 14, [flyTarget.lng, flyTarget.lat], false, 450);
  }, [phase, flyTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (phase !== 'ready' || !map || !activeTarget || activeTarget.nonce === 0) return;
    map.setZoomAndCenter(activeTarget.zoom ?? 16, [activeTarget.lng, activeTarget.lat], false, 400);
  }, [phase, activeTarget]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full bg-[#eaf4ee]" />

      {phase === 'loading' && (
        <div className="absolute inset-0 z-[401] flex flex-col items-center justify-center gap-3 bg-[#eaf4ee]/90 text-ink-soft">
          <span className="locate-pin text-4xl">📍</span>
          <span className="text-sm">地图加载中…</span>
        </div>
      )}

      {phase === 'error' && (
        <div className="absolute inset-0 z-[401] flex flex-col items-center justify-center gap-2 bg-cream px-8 text-center">
          <span className="text-4xl">🗺️</span>
          <p className="text-sm font-semibold text-ink">地图暂未就绪</p>
          <p className="text-xs leading-relaxed text-ink-soft">
            {mapConfig && !mapConfig.enabled
              ? '还没有配置高德地图 Key。列表与报名功能仍可正常使用，地图将在管理员配置后自动出现。'
              : '地图加载失败，请检查网络后刷新页面。下方地点列表不受影响。'}
          </p>
        </div>
      )}
    </div>
  );
}
