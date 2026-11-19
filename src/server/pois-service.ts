/**
 * 位置 → 推荐 → 入库 闭环编排
 *
 * 流程：用户确认位置（定位/搜索）→ 推导城市 → 检查该城市(分类)数据新鲜度
 * → 过期/缺失则调飞猪 search_poi 拉取 → 规范化 + WGS84→GCJ-02 + 分类映射 → upsert 入库
 * → 从数据库返回带距离的卡片列表（用户端只消费 DB 数据）
 */
import "server-only";
import type { LatLng } from "@/lib/geo";
import { getTab, POI_TABS } from "@/lib/poi-categories";
import { searchFlyaiPoi, isFlyaiConfigured } from "@/server/flyai-service";
import { reverseGeocodeCity } from "@/server/amap-service";
import {
  countFreshPois,
  listPois,
  listPoiCities,
  nearestPoiCity,
  upsertFlyaiPois,
} from "@/server/pois-repo";
import type { PoiCard } from "@/lib/types";

/** 数据新鲜度：7 天内拉取过该 (城市, tab) 则不重复拉（减少飞猪调用次数） */
const FRESH_MS = 7 * 24 * 60 * 60 * 1000;
/** 同一 (城市, tab) 进程内最短拉取间隔（防抖，避免并发打爆飞猪配额） */
const FETCH_THROTTLE_MS = 60 * 1000;

const lastFetchAt = new Map<string, number>();

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** 预拉取默认城市清单（热门旅游城市，可随数据库已有城市动态扩展） */
const PREFETCH_CITIES = [
  "北京", "上海", "广州", "深圳", "杭州", "成都", "重庆", "西安", "南京", "武汉",
  "长沙", "苏州", "厦门", "青岛", "大连", "昆明", "丽江", "大理", "桂林", "三亚",
  "海口", "珠海", "惠州", "东莞", "佛山", "宁波", "无锡", "天津", "郑州", "济南",
  "福州", "合肥", "南昌", "贵阳", "兰州", "哈尔滨", "沈阳", "长春", "石家庄", "太原",
  "呼和浩特", "乌鲁木齐", "拉萨", "西宁", "银川", "南宁", "温州", "徐州", "洛阳", "泉州",
];

/** 城市名归一化：去「市」等后缀 */
export function normalizeCityName(raw: string): string {
  return raw.trim().replace(/(市|地区|盟|自治州)$/, "");
}

/**
 * 城市推导链：
 * 1. 显式 city 参数（搜索定位时前端带入）
 * 2. 高德逆地理（GCJ-02 坐标 → 城市；未配置 Key 时静默失败）
 * 3. 数据库中最近游玩点的城市（80km 内）
 */
export async function resolveCity(opts: {
  city?: string | null;
  origin: LatLng | null;
}): Promise<string | null> {
  if (opts.city?.trim()) return normalizeCityName(opts.city);
  if (opts.origin) {
    const viaAmap = await reverseGeocodeCity(opts.origin.lng, opts.origin.lat);
    if (viaAmap) return normalizeCityName(viaAmap);
    const viaDb = await nearestPoiCity(opts.origin);
    if (viaDb) return viaDb;
  }
  return null;
}

/** 某 (城市, tab) 数据过期则拉取飞猪并入库；返回是否触发了拉取（管理后台「手动拉取」也调用它） */
export async function ensureFresh(city: string, tabKey: string): Promise<boolean> {
  if (!(await isFlyaiConfigured())) return false;

  const throttleKey = `${city}:${tabKey}`;
  const last = lastFetchAt.get(throttleKey) ?? 0;
  if (Date.now() - last < FETCH_THROTTLE_MS) return false;

  // 先同步占位再 await，避免两个并发请求都通过上面的 throttle 检查后各自触发飞猪拉取（重复消耗配额）
  lastFetchAt.set(throttleKey, Date.now());

  const freshSince = new Date(Date.now() - FRESH_MS).toISOString();
  const freshCount = await countFreshPois(city, tabKey, freshSince);
  if (freshCount >= 3) return false;

  const tab = getTab(tabKey);
  try {
    const items = await searchFlyaiPoi({
      city,
      ...(tab.english ? { category: tab.english } : {}),
    });
    const saved = await upsertFlyaiPois(city, items);
    console.log(`[pois-service] 拉取飞猪 ${city}/${tabKey}: ${items.length} 条，入库 ${saved} 条`);
    return saved > 0;
  } catch (err) {
    console.error(`[pois-service] 飞猪拉取失败 ${city}/${tabKey}:`, err);
    return false;
  }
}

export interface NearbyQuery {
  origin: LatLng | null;
  city?: string | null;
  tab?: string | null;
}

export interface NearbyResult {
  city: string | null;
  tab: string;
  pois: PoiCard[];
  /** 本次是否触发了飞猪拉取（前端可用于「正在为你搜罗」提示） */
  refreshed: boolean;
}

/** 用户端核心查询：位置/城市 → （按需拉飞猪入库）→ DB 附近列表 */
export async function getNearbyPois(query: NearbyQuery): Promise<NearbyResult> {
  const tab = query.tab?.trim() || "全部";
  const city = await resolveCity({ city: query.city, origin: query.origin });

  let refreshed = false;
  if (city) {
    refreshed = await ensureFresh(city, tab);
    // 「全部」tab 下如果整城数据都为空，补一次通用拉取（ensureFresh 已覆盖）
  }

  const pois = await listPois({
    city,
    tab,
    origin: query.origin,
    limit: 60,
    withTrips: true,
  });
  return { city, tab, pois, refreshed };
}

export interface PrefetchResult {
  city: string;
  tab: string;
  saved: number;
  skipped: boolean;
}

/**
 * 预拉取所有地区（默认城市清单 + 数据库已有城市）的全部分类游玩点入库。
 * - force=true：无条件全量拉取（管理后台「拉取所有地区」按钮）
 * - force=false：跳过 7 天内已新鲜的 (城市, tab)（每周定时任务用，减少重复调用）
 */
export async function prefetchAllCities(force = false): Promise<PrefetchResult[]> {
  if (!(await isFlyaiConfigured())) return [];

  const dbCities = await listPoiCities();
  const cities = Array.from(new Set([...PREFETCH_CITIES, ...dbCities]));
  const freshSince = new Date(Date.now() - FRESH_MS).toISOString();
  const results: PrefetchResult[] = [];

  for (const city of cities) {
    for (const tab of POI_TABS) {
      if (!force) {
        const freshCount = await countFreshPois(city, tab.key, freshSince);
        if (freshCount >= 3) {
          results.push({ city, tab: tab.key, saved: 0, skipped: true });
          continue;
        }
      }
      try {
        const items = await searchFlyaiPoi({
          city,
          ...(tab.english ? { category: tab.english } : {}),
        });
        const saved = await upsertFlyaiPois(city, items);
        console.log(`[pois-service] 预拉取 ${city}/${tab.key}: ${items.length} 条，入库 ${saved} 条`);
        results.push({ city, tab: tab.key, saved, skipped: false });
      } catch (err) {
        console.error(`[pois-service] 预拉取失败 ${city}/${tab.key}:`, err);
        results.push({ city, tab: tab.key, saved: 0, skipped: false });
      }
      // 速率限制，避免短时间高频调用飞猪
      await sleep(200);
    }
  }
  return results;
}
