import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { wgs84ToGcj02 } from "./coord-transform";
import type { LatLng } from "./geo";

/**
 * 获取当前位置（WGS84 → GCJ-02，高德底图坐标系）。
 * - 原生 App（Capacitor）：走 @capacitor/geolocation 原生插件，绕过 WebView 对
 *   `navigator.geolocation` 的安全上下文（HTTPS）限制，由系统弹出授权框。
 * - Web：走浏览器 navigator.geolocation。
 *
 * 失败（拒绝授权 / 服务未开启 / 浏览器不支持）抛 Error，由调用方决定提示文案。
 */
export async function getCurrentPositionGcj(): Promise<LatLng> {
  if (Capacitor.isNativePlatform()) {
    const perm = await Geolocation.requestPermissions({ permissions: ["location"] });
    if (perm.location !== "granted") {
      throw new Error("定位授权被拒绝");
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 300000,
    });
    const g = wgs84ToGcj02(pos.coords.longitude, pos.coords.latitude);
    return { lat: g.lat, lng: g.lng };
  }

  return new Promise<LatLng>((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("当前浏览器不支持定位"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const g = wgs84ToGcj02(pos.coords.longitude, pos.coords.latitude);
        resolve({ lat: g.lat, lng: g.lng });
      },
      (err) => {
        reject(
          err.code === err.PERMISSION_DENIED
            ? new Error("定位授权被拒绝")
            : new Error("定位失败，请搜索选择出发点"),
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 },
    );
  });
}
