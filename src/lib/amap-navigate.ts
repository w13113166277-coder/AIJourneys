/**
 * 高德地图 App 导航（URI Scheme 唤醒高德 App）。
 * 坐标用 GCJ-02（与高德坐标系一致，项目入库即为 GCJ-02）。
 */

export interface NavTarget {
  name: string;
  lat: number;
  lng: number;
}

/** 唤起高德地图 App 导航到目标点；未安装高德时回退高德网页导航 */
export function openAmapNavigation(target: NavTarget): void {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent.toLowerCase() : "";
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const scheme = isIOS ? "iosamap" : "androidamap";
  // t=0 驾车 / t=1 公交 / t=2 步行；dev=0 表示 GCJ-02 坐标
  const uri =
    `${scheme}://route/plan?sourceApplication=aitravel` +
    `&dlat=${target.lat}&dlon=${target.lng}&dname=${encodeURIComponent(target.name)}&dev=0&t=0`;

  try {
    // Capacitor WebView 会对非 allowNavigation 的 scheme 走 ACTION_VIEW 唤起 App
    window.location.href = uri;
  } catch {
    // 个别 WebView 直接设置 location.href 抛异常时忽略
  }

  // 兜底：600ms 后页面仍在前台说明 scheme 未成功唤起（未装高德），回退网页导航
  const fallbackUrl = `https://uri.amap.com/navigation?to=${target.lng},${target.lat},${encodeURIComponent(target.name)}&mode=car&src=aitravel`;
  window.setTimeout(() => {
    if (!document.hidden) window.location.href = fallbackUrl;
  }, 600);
}
