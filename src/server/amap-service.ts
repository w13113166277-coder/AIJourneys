import "server-only";
import { getSetting } from "./settings-repo";

/**
 * 高德 Web 服务代理（服务端调用，Key 只存在后台配置中，不暴露给浏览器）：
 * - 关键字 POI 搜索（用于后台扩充地点）
 * - 地理编码（地址 → GCJ-02 经纬度）
 * 文档：https://lbs.amap.com/api/webservice/guide/api/search
 */

const REST_BASE = "https://restapi.amap.com/v3";

interface AmapBaseResponse {
  status: string;
  info: string;
  infocode?: string;
}

async function callAmap(path: string, params: Record<string, string>): Promise<unknown> {
  const key = await getSetting("amap_service_key");
  if (!key) {
    const err = new Error("尚未配置高德 Web 服务 Key");
    (err as Error & { code?: string }).code = "AMAP_NOT_CONFIGURED";
    throw err;
  }
  const url = new URL(`${REST_BASE}${path}`);
  url.searchParams.set("key", key);
  url.searchParams.set("output", "JSON");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`高德服务请求失败：${res.status}`);
  const json = (await res.json()) as AmapBaseResponse;
  if (json.status !== "1") {
    throw new Error(`高德服务返回错误：${json.info || "未知错误"}`);
  }
  return json;
}

export interface AmapPoi {
  id: string;
  name: string;
  city: string;
  district: string;
  address: string;
  location: { lng: number; lat: number } | null;
  type: string;
}

function parseLocation(loc: string | undefined): { lng: number; lat: number } | null {
  if (!loc || typeof loc !== "string") return null;
  const [lngStr, latStr] = loc.split(",");
  const lng = Number(lngStr);
  const lat = Number(latStr);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return { lng, lat };
}

/** 已过滤出有效坐标的 POI（location 必定非空） */
export type AmapPoiLocated = AmapPoi & { location: { lng: number; lat: number } };

/** 关键字 POI 搜索：返回 GCJ-02 坐标，可直接入库 */
export async function searchPoi(keywords: string, city?: string): Promise<AmapPoiLocated[]> {
  const json = (await callAmap("/place/text", {
    keywords,
    ...(city ? { city, citylimit: "false" } : {}),
    offset: "20",
    page: "1",
    extensions: "base",
  })) as { pois?: Array<Record<string, string>> };
  return (json.pois ?? [])
    .filter((p) => p.location && p.location !== "[]")
    .map((p) => ({
      id: p.id,
      name: p.name,
      city: p.cityname ?? p.city ?? "",
      district: p.adname ?? "",
      address: p.address ?? "",
      location: parseLocation(p.location),
      type: p.type ?? "",
    }))
    .filter((p): p is AmapPoi & { location: NonNullable<AmapPoi["location"]> } => p.location !== null);
}

/**
 * 逆地理编码：GCJ-02 经纬度 → 城市名（去掉「市」后缀；失败/未配置返回 null，不抛错）
 * 用于「位置确认 → 飞猪拉取」闭环中从定位推导城市
 */
export async function reverseGeocodeCity(lng: number, lat: number): Promise<string | null> {
  try {
    const json = (await callAmap("/geocode/regeo", {
      location: `${lng},${lat}`,
      extensions: "base",
    })) as {
      regeocode?: {
        addressComponent?: { city?: string | string[]; province?: string; township?: string };
      };
    };
    const ac = json.regeocode?.addressComponent;
    if (!ac) return null;
    // 直辖市 city 为 []，退回 province
    const raw =
      (Array.isArray(ac.city) ? undefined : ac.city) || ac.province || "";
    const normalized = raw.replace(/(市|地区|盟|自治州)$/, "").trim();
    return normalized || null;
  } catch {
    return null;
  }
}

/** 距离（米）：haversine 公式，GCJ-02 坐标两两之间 */
function distanceMeters(a: { lng: number; lat: number }, b: { lng: number; lat: number }): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** 集合点候选：周边 POI + 与定位点的距离 */
export interface GatherPoi extends AmapPoi {
  location: { lng: number; lat: number };
  distance: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 把「武林门地铁站A1口 / 武林门(地铁站) / 龙翔桥地铁站出入口」归一化为站点 key「武林门」 */
function stationKey(name: string): string {
  return name
    .replace(/[（(].*?[)）]/g, "") // 去掉 (地铁站)
    .replace(/地铁站?/g, "") // 去掉「地铁站」/「地铁」
    .replace(/[A-Za-z]*\d*号?出入口$/, "") // 去掉结尾出入口 / A1号出入口
    .replace(/[A-Za-z]*\d*号?口$/, "") // 去掉结尾 A1口 / B5号口
    .trim();
}

/**
 * 周边集合点推荐：围绕指定 GCJ-02 坐标，按「适合人群碰头」的 POI 类型聚合搜索。
 * 偏好地铁站 → 公交站 → 景区入口/游客中心 → 停车场出入口，
 * 多请求结果合并去重，按距离升序，最多 limit 条。
 * 注意：高德 Web 服务有 QPS 限制，多类型请求必须顺序执行并留间隔，并发会被限流返回空。
 */
export async function recommendGatherPoints(
  lng: number,
  lat: number,
  radius = 1500,
  limit = 10,
): Promise<GatherPoi[]> {
  // 各类型检索半径与名称白名单（交通节点可稍远）
  // 每类在最终结果中的最大条数（保证类型丰富，避免一类停车场刷满）
  const queries: Array<{
    types: string;
    radius: number;
    nameMustInclude?: string[];
    /** 同站点多出口聚合（地铁） */
    collapseByStation?: boolean;
    quota: number;
  }> = [
    // 优先级 1：地铁站（150500 站本体 + 150501 出入口）——最常见碰头点，放宽到 2km，多出口按站聚合
    { types: "150500|150501", radius: Math.max(radius, 2000), collapseByStation: true, quota: 3 },
    // 优先级 2：公交站（150700）
    { types: "150700", radius, quota: 3 },
    // 优先级 3：游客中心/景区入口/大门/集散中心（风景名胜 110000 内名称过滤）
    { types: "110000", radius, nameMustInclude: ["游客", "入口", "大门", "售票", "集散", "广场"], quota: 2 },
    // 优先级 4：停车场出入口兜底（自驾汇合；名称须含出入口字样，避免大片场内车位）
    { types: "150900", radius, nameMustInclude: ["出入口", "入口", "出口"], quota: 2 },
  ];

  const groups: GatherPoi[][] = [];

  for (let qi = 0; qi < queries.length; qi += 1) {
    const q = queries[qi];
    let json: { pois?: Array<Record<string, string>> };
    try {
      json = (await callAmap("/place/around", {
        location: `${lng},${lat}`,
        radius: String(q.radius),
        sortrule: "distance",
        offset: "20",
        page: "1",
        extensions: "base",
        types: q.types,
      })) as { pois?: Array<Record<string, string>> };
    } catch {
      // 单类型失败（如 QPS 限流）不影响其他类型
      groups.push([]);
      if (qi < queries.length - 1) await sleep(200);
      continue;
    }

    const group: GatherPoi[] = [];
    const groupCoords = new Set<string>();
    const seenStations = new Set<string>();
    for (const p of json.pois ?? []) {
      const loc = parseLocation(p.location);
      if (!loc) continue;
      const rawName = (p.name ?? "").trim();
      if (!rawName) continue;
      if (q.nameMustInclude && !q.nameMustInclude.some((kw) => rawName.includes(kw))) continue;

      // 地铁多出口聚合为一个站点：优先保留「XX(地铁站)」站本体，否则保留最近出口
      let name = rawName;
      if (q.collapseByStation) {
        const sk = stationKey(rawName);
        if (!sk || seenStations.has(sk)) continue;
        seenStations.add(sk);
        const isStationBody = /[（(].*地铁站.*[)）]/.test(rawName);
        name = isStationBody ? `${sk}地铁站` : `${sk}地铁站（最近出口）`;
      }

      const coordKey = `${loc.lng.toFixed(5)},${loc.lat.toFixed(5)}`;
      if (groupCoords.has(coordKey)) continue;
      groupCoords.add(coordKey);
      group.push({
        id: p.id ?? coordKey,
        name,
        city: p.cityname ?? p.city ?? "",
        district: p.adname ?? "",
        address: p.address ?? "",
        location: loc,
        type: p.type ?? "",
        distance: distanceMeters({ lng, lat }, loc),
      });
    }
    groups.push(group.sort((a, b) => a.distance - b.distance));

    // 留 QPS 间隔（最后一次无需等待）
    if (qi < queries.length - 1) await sleep(200);
  }

  // 按类型配额取数：每类取最近 quota 条（坐标跨类去重），保证类型丰富
  const result: GatherPoi[] = [];
  const pickedCoords = new Set<string>();
  for (let gi = 0; gi < groups.length; gi += 1) {
    let taken = 0;
    for (const item of groups[gi]) {
      if (taken >= queries[gi].quota) break;
      const ck = `${item.location.lng.toFixed(5)},${item.location.lat.toFixed(5)}`;
      if (pickedCoords.has(ck)) continue;
      pickedCoords.add(ck);
      result.push(item);
      taken += 1;
    }
  }
  // 配额取完仍不足 limit：按距离放开补齐
  if (result.length < limit) {
    for (const g of groups) {
      for (const item of g) {
        if (result.length >= limit) break;
        const ck = `${item.location.lng.toFixed(5)},${item.location.lat.toFixed(5)}`;
        if (pickedCoords.has(ck)) continue;
        pickedCoords.add(ck);
        result.push(item);
      }
      if (result.length >= limit) break;
    }
  }
  return result.sort((a, b) => a.distance - b.distance).slice(0, limit);
}

/** 地理编码：地址 → GCJ-02 */
export async function geocodeAddress(
  address: string,
  city?: string,
): Promise<{ lng: number; lat: number; formatted: string } | null> {
  const json = (await callAmap("/geocode/geo", {
    address,
    ...(city ? { city } : {}),
  })) as { geocodes?: Array<{ location?: string; formatted_address?: string }> };
  const first = json.geocodes?.[0];
  const loc = parseLocation(first?.location);
  if (!loc) return null;
  return { ...loc, formatted: first?.formatted_address ?? address };
}

/**
 * 路线耗时（秒）：优先公交地铁（transit/integrated 最快方案），无结果时降级步行。
 * 用于公平会合点助手比较各成员到集合点的耗时；失败/未配置返回 null（不抛错）。
 */
export async function routeDurationSeconds(
  origin: { lng: number; lat: number },
  destination: { lng: number; lat: number },
  city: string,
): Promise<number | null> {
  const o = `${origin.lng.toFixed(6)},${origin.lat.toFixed(6)}`;
  const d = `${destination.lng.toFixed(6)},${destination.lat.toFixed(6)}`;
  try {
    const json = (await callAmap("/direction/transit/integrated", {
      origin: o,
      destination: d,
      city,
      city2: city,
      strategy: "0",
      nightflag: "0",
    })) as { route?: { transits?: Array<{ duration?: string }> } };
    const durations = (json.route?.transits ?? [])
      .map((t) => Number(t.duration))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (durations.length > 0) return Math.min(...durations);
  } catch {
    // 公交无结果（距离过短/跨城等）→ 尝试步行
  }
  try {
    const json = (await callAmap("/direction/walking", {
      origin: o,
      destination: d,
    })) as { route?: { paths?: Array<{ duration?: string }> } };
    const durations = (json.route?.paths ?? [])
      .map((p) => Number(p.duration))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (durations.length > 0) return Math.min(...durations);
  } catch {
    // 忽略：返回 null 由上层展示「无法计算」
  }
  return null;
}
