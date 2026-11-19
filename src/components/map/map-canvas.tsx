'use client';

import dynamic from 'next/dynamic';
import type { MapViewProps } from './map-view';

const MapViewLazy = dynamic(() => import('./map-view').then((m) => m.MapView), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#eaf4ee]">
      <div className="flex flex-col items-center gap-3 text-ink-soft">
        <span className="locate-pin text-4xl">📍</span>
        <span className="text-sm">地图加载中…</span>
      </div>
    </div>
  ),
});

export function MapCanvas(props: MapViewProps) {
  return <MapViewLazy {...props} />;
}

export type { FlyTarget } from './map-view';
