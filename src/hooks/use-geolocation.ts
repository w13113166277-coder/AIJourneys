'use client';

import { useCallback, useState } from 'react';
import { DEFAULT_CENTER, type LatLng } from '@/lib/geo';
import { wgs84ToGcj02 } from '@/lib/coord-transform';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

export type LocateStatus = 'idle' | 'locating' | 'success' | 'denied' | 'unavailable';

interface GeolocationState {
  coords: LatLng;
  status: LocateStatus;
  /** 是否使用的兜底默认位置（用户拒绝授权 / 浏览器不支持 / 定位服务未开启） */
  isFallback: boolean;
  errorMessage: string | null;
  updatedAt: number;
}

/**
 * 定位 Hook
 * - 原生 App（Capacitor）：走 @capacitor/geolocation 原生插件——绕过 WebView 对
 *   `navigator.geolocation` 的安全上下文（HTTPS）限制，由系统弹出授权框；
 *   返回 WGS84，统一转 GCJ-02（高德底图坐标系）。
 * - Web：走浏览器 navigator.geolocation（WGS84 → GCJ-02）。
 * - 拒绝 / 失败：落到默认中心（北京），由 UI 提示用户可手动搜索。
 */
export function useGeolocation(): GeolocationState & { locate: () => void } {
  const [state, setState] = useState<GeolocationState>({
    coords: DEFAULT_CENTER,
    status: 'idle',
    isFallback: true,
    errorMessage: null,
    updatedAt: 0,
  });

  const settle = useCallback(
    (coords: LatLng, status: LocateStatus, isFallback: boolean, errorMessage: string | null) => {
      setState({ coords, status, isFallback, errorMessage, updatedAt: Date.now() });
    },
    [],
  );

  const toGcj = useCallback((lng: number, lat: number): LatLng => {
    const g = wgs84ToGcj02(lng, lat);
    return { lat: g.lat, lng: g.lng };
  }, []);

  /** 原生定位：先申请权限（触发系统授权框），再取坐标 */
  const locateNative = useCallback(async () => {
    try {
      const perm = await Geolocation.requestPermissions({ permissions: ['location'] });
      if (perm.location !== 'granted') {
        settle(DEFAULT_CENTER, 'denied', true, '定位授权被拒绝，已为你打开默认地图');
        return;
      }
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 300000,
      });
      settle(toGcj(pos.coords.longitude, pos.coords.latitude), 'success', false, null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Android 定位服务（GPS/网络）未开启时插件会抛错
      const disabled = /not enabled|disabled|off|service/i.test(msg);
      settle(
        DEFAULT_CENTER,
        disabled ? 'unavailable' : 'denied',
        true,
        disabled
          ? '手机定位服务未开启，已为你打开默认地图'
          : '暂时没获取到定位，已为你打开默认地图',
      );
    }
  }, [settle, toGcj]);

  /** Web 定位：浏览器 navigator.geolocation */
  const locateWeb = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      settle(DEFAULT_CENTER, 'unavailable', true, '当前浏览器不支持定位，已为你打开默认地图');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => settle(toGcj(pos.coords.longitude, pos.coords.latitude), 'success', false, null),
      (err) => {
        const denied = err.code === err.PERMISSION_DENIED;
        settle(
          DEFAULT_CENTER,
          denied ? 'denied' : 'unavailable',
          true,
          denied ? '定位授权被拒绝，已为你打开默认地图' : '暂时没获取到定位，已为你打开默认地图',
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 },
    );
  }, [settle, toGcj]);

  const locate = useCallback(() => {
    setState((s) => ({ ...s, status: 'locating', errorMessage: null }));
    if (Capacitor.isNativePlatform()) {
      void locateNative();
    } else {
      locateWeb();
    }
  }, [locateNative, locateWeb]);

  return { ...state, locate };
}
