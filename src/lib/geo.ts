/** 地理计算与定位相关工具 */

export interface LatLng {
  lat: number;
  lng: number;
}

/** 定位失败 / 拒绝授权时的兜底中心（北京·天安门，GCJ-02 坐标，与高德底图对齐） */
export const DEFAULT_CENTER: LatLng = { lat: 39.911002, lng: 116.403744 };

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Haversine 公式计算两点球面距离（km），坐标 WGS84 */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** 距离展示：<1km 用米，其余保留一位小数 */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

/** 当地日期 YYYY-MM-DD（用用户浏览器时区） */
export function toDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 下一个（或本周）周六，用于表单默认出行日期 */
export function nextSaturday(from: Date = new Date()): Date {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0=周日 ... 6=周六
  const delta = (6 - day + 7) % 7;
  d.setDate(d.getDate() + delta);
  return d;
}

/** 友好日期：MM月DD日 周X */
const WEEK_LABEL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export function formatDateCN(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${WEEK_LABEL[d.getDay()]}`;
}

/** 友好日期时间（集合时间）：MM月DD日 周X HH:mm */
export function formatDateTimeCN(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${WEEK_LABEL[d.getDay()]} ${hh}:${mm}`;
}

/** 群聊消息时间：今天 HH:mm；今年 MM-DD HH:mm；跨年 YYYY-MM-DD */
export function formatChatTime(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `${hh}:${mm}`;
  const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (d.getFullYear() === now.getFullYear()) return `${md} ${hh}:${mm}`;
  return `${d.getFullYear()}-${md}`;
}

/** 集合时间简写："12-06 09:00" */
export function formatGatherTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${md} ${hm}`;
}

/** 群聊天分隔条：今天 / 昨天 / X月X日 / XXXX年X月X日 */
export function formatChatDay(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const now = new Date();
  const dayOf = (v: Date): number => new Date(v.getFullYear(), v.getMonth(), v.getDate()).getTime();
  const diffDays = Math.round((dayOf(now) - dayOf(d)) / 86400000);
  if (diffDays <= 0) return '今天';
  if (diffDays === 1) return '昨天';
  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  if (d.getFullYear() === now.getFullYear()) return md;
  return `${d.getFullYear()}年${md}`;
}

/** 群聊气泡旁时间：HH:mm */
export function formatChatClock(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
