/**
 * 游玩点（飞猪 POI）+ 收藏 数据层
 * 统一使用 Supabase SDK（PostgREST），服务端 service_role key 绕过 RLS
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import { haversineKm, type LatLng } from "@/lib/geo";
import { mapCategoryToTab } from "@/lib/poi-categories";
import { wgs84ToGcj02 } from "@/lib/coord-transform";
import { geocodeAddress } from "@/server/amap-service";
import type { FlyaiPoi } from "@/server/flyai-service";
import type { PoiCard, PoiDetail } from "@/lib/types";
import { chinaTodayStr } from "@/lib/date";

export interface PoiRow {
  id: number;
  poi_id: string | null;
  name: string;
  address: string | null;
  city: string;
  category: string | null;
  category_tab: string;
  description: string | null;
  lat: string | null;
  lng: string | null;
  image: string | null;
  price: string | null;
  price_text: string | null;
  jump_url: string | null;
  poi_level: number | null;
  free: boolean | null;
  rank: string | null;
  ticket_name: string | null;
  source: string;
  updated_at: string;
}

function num(v: string | null): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toCard(row: PoiRow, origin: LatLng | null): PoiCard {
  const lat = num(row.lat);
  const lng = num(row.lng);
  const card: PoiCard = {
    id: row.id,
    poi_id: row.poi_id,
    name: row.name,
    address: row.address,
    city: row.city,
    category: row.category,
    category_tab: row.category_tab,
    description: row.description,
    lat,
    lng,
    image: row.image,
    price: num(row.price),
    price_text: row.price_text,
    jump_url: row.jump_url,
    poi_level: row.poi_level,
    free: row.free,
    rank: row.rank,
  };
  if (origin && lat != null && lng != null) {
    card.distance_km = Math.round(haversineKm(origin, { lat, lng }) * 100) / 100;
  }
  return card;
}

/**
 * 飞猪 POI 规范化入库（幂等 upsert）：
 * - 坐标 WGS84 → GCJ-02 转换（飞猪返回≈WGS84，地图体系为 GCJ-02）
 * - 优先按 poi_id upsert；无 poi_id 按 (name, city) upsert
 */
export async function upsertFlyaiPois(city: string, items: FlyaiPoi[]): Promise<number> {
  const client = getSupabaseClient();
  let saved = 0;

  for (const it of items) {
    // 坐标转换：飞猪实测≈WGS84 → GCJ-02
    let lat = it.lat;
    let lng = it.lng;
    if (lat != null && lng != null) {
      const g = wgs84ToGcj02(lng, lat);
      lng = g.lng;
      lat = g.lat;
    }
    const row = {
      ...(it.poiId ? { poi_id: it.poiId } : {}),
      name: it.name.slice(0, 128),
      address: (it.address || null)?.slice(0, 256) ?? null,
      city: city.slice(0, 64),
      category: (it.category || null)?.slice(0, 64) ?? null,
      category_tab: mapCategoryToTab(it.category),
      description: it.description || null,
      lat: lat != null ? lat.toFixed(6) : null,
      lng: lng != null ? lng.toFixed(6) : null,
      image: it.image,
      price: it.price != null ? String(it.price) : null,
      price_text: it.priceText?.slice(0, 64) ?? null,
      jump_url: it.jumpUrl,
      poi_level: it.poiLevel,
      free: it.free,
      rank: it.rank?.slice(0, 128) ?? null,
      ticket_name: it.ticketName?.slice(0, 256) ?? null,
      source: "flyai",
      updated_at: new Date().toISOString(),
    };

    const conflict = it.poiId ? "poi_id" : "name,city";
    const { error } = await client.from("pois").upsert(row, { onConflict: conflict });
    if (error) {
      // 名称撞唯一约束（poi_id 不同但同名同城）时退化为按名称更新
      if (it.poiId) {
        const { error: e2 } = await client
          .from("pois")
          .upsert({ ...row, poi_id: it.poiId }, { onConflict: "name,city" });
        if (!e2) {
          saved += 1;
          continue;
        }
      }
      console.error("[pois-repo] upsert 失败:", error.message, it.name);
      continue;
    }
    saved += 1;
  }
  return saved;
}

export interface CreateCustomPoiInput {
  name: string;
  address?: string | null;
  city?: string | null;
  /** GCJ-02 坐标（地图选点/搜索候选已是 GCJ-02；手输名称时留空，服务端地理编码补全） */
  lat?: number | null;
  lng?: number | null;
}

/**
 * 用户自定义旅行地（source=custom，不进入飞猪推荐流）：
 * 同名同城已存在则直接复用；无坐标时用高德地理编码补全。
 */
export async function createCustomPoi(input: CreateCustomPoiInput): Promise<PoiCard> {
  const client = getSupabaseClient();
  const name = input.name.trim().slice(0, 128);
  const city = (input.city ?? "").trim().slice(0, 64) || "自定义";

  let lat = input.lat ?? null;
  let lng = input.lng ?? null;
  let address = input.address?.trim().slice(0, 256) || null;

  if (lat == null || lng == null) {
    try {
      const geo = await geocodeAddress(address ? `${name}${address}` : name, city !== "自定义" ? city : undefined);
      if (geo) {
        lat = geo.lat;
        lng = geo.lng;
        address = address ?? geo.formatted;
      }
    } catch (e) {
      console.error("[pois-repo] 自定义地点地理编码失败:", e instanceof Error ? e.message : e);
    }
  }

  // 同名同城去重复用（不限 source：既有飞猪/种子点也直接复用，避免 (name,city) 唯一索引冲突导致 500）
  const { data: exist } = await client
    .from("pois")
    .select("*")
    .eq("name", name)
    .eq("city", city)
    .limit(1)
    .maybeSingle();
  if (exist) return toCard(exist as PoiRow, null);

  const row = {
    poi_id: null,
    name,
    address,
    city,
    category: "自定义地点",
    category_tab: "custom",
    description: "用户自定义旅行地",
    lat: lat != null ? lat.toFixed(6) : null,
    lng: lng != null ? lng.toFixed(6) : null,
    image: null,
    price: null,
    price_text: null,
    jump_url: null,
    poi_level: null,
    free: null,
    rank: null,
    ticket_name: null,
    source: "custom",
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await client.from("pois").insert(row).select("*").single();
  if (error) throw new Error(`创建自定义地点失败: ${error.message}`);
  return toCard(data as PoiRow, lat != null && lng != null ? { lat, lng } : null);
}

/** 指定 (城市, tab) 的新鲜数据条数（用于闭环是否重新拉取的判断） */
export async function countFreshPois(city: string, tab: string, freshSinceIso: string): Promise<number> {
  const client = getSupabaseClient();
  let q = client
    .from("pois")
    .select("id", { count: "exact", head: true })
    .eq("city", city)
    .neq("source", "custom")
    .gte("updated_at", freshSinceIso);
  if (tab !== "全部") q = q.eq("category_tab", tab);
  const { count, error } = await q;
  if (error) return 0;
  return count ?? 0;
}

/** 最近一次拉取时间（某城市） */
export async function latestUpdatedAt(city: string): Promise<string | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("pois")
    .select("updated_at")
    .eq("city", city)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data?.updated_at ?? null;
}

/** 数据库中已有游玩点的城市去重列表（供预拉取所有地区用） */
export async function listPoiCities(): Promise<string[]> {
  const client = getSupabaseClient();
  const { data, error } = await client.from("pois").select("city").neq("source", "custom");
  if (error) return [];
  return Array.from(new Set((data ?? []).map((r) => (r as { city: string | null }).city).filter((c): c is string => !!c)));
}

interface ListOptions {
  city?: string | null;
  tab?: string | null;
  origin: LatLng | null;
  limit?: number;
  /** 附带进行中的旅行聚合（trip_count / participant_count） */
  withTrips?: boolean;
}

/** 游玩点卡片列表：按距离升序（无坐标时按更新时间），附进行中的旅行角标 */
export async function listPois(opts: ListOptions): Promise<PoiCard[]> {
  const client = getSupabaseClient();
  let q = client
    .from("pois")
    .select("*")
    .neq("source", "custom")
    .order("updated_at", { ascending: false })
    .limit(opts.limit ?? 120);
  if (opts.city) q = q.eq("city", opts.city);
  if (opts.tab && opts.tab !== "全部") q = q.eq("category_tab", opts.tab);

  const { data, error } = await q;
  if (error) throw new Error(`查询游玩点失败: ${error.message}`);
  const rows = (data ?? []) as PoiRow[];

  const cards = rows.map((r) => toCard(r, opts.origin));
  cards.sort((a, b) => (a.distance_km ?? Number.MAX_SAFE_INTEGER) - (b.distance_km ?? Number.MAX_SAFE_INTEGER));

  if (opts.withTrips && cards.length > 0) {
    await attachTripStats(cards);
  }
  return cards.slice(0, opts.limit ?? 50);
}

/** 给卡片附进行中的旅行数 / 参与人数角标（满员行程不计入，避免暗示还有可加入的约伴） */
async function attachTripStats(cards: PoiCard[]): Promise<void> {
  const client = getSupabaseClient();
  const ids = cards.map((c) => c.id);
  const today = chinaTodayStr();
  const { data: tripRows, error } = await client
    .from("trips")
    .select("id, poi_id, max_people")
    .in("poi_id", ids)
    .eq("status", "open")
    .gte("depart_date", today);
  if (error || !tripRows || tripRows.length === 0) return;

  const tripIds = tripRows.map((t) => t.id as number);
  const { data: partRows } = await client.from("trip_participants").select("trip_id").in("trip_id", tripIds);
  const countByTrip = new Map<number, number>();
  for (const p of partRows ?? []) {
    const tid = p.trip_id as number;
    countByTrip.set(tid, (countByTrip.get(tid) ?? 0) + 1);
  }
  const tripsByPoi = new Map<number, { trips: number; people: number }>();
  for (const t of tripRows) {
    const tid = t.id as number;
    const joined = countByTrip.get(tid) ?? 0;
    const maxPeople = (t.max_people as number | null) ?? 0;
    // 已满员：不可再加入，不计入「N 人想去」角标
    if (maxPeople > 0 && joined >= maxPeople) continue;
    const pid = t.poi_id as number;
    const cur = tripsByPoi.get(pid) ?? { trips: 0, people: 0 };
    cur.trips += 1;
    cur.people += joined;
    tripsByPoi.set(pid, cur);
  }
  for (const c of cards) {
    const agg = tripsByPoi.get(c.id);
    if (agg) {
      c.trip_count = agg.trips;
      c.participant_count = agg.people;
    }
  }
}

export async function getPoiRow(id: number): Promise<PoiRow | null> {
  const client = getSupabaseClient();
  const { data, error } = await client.from("pois").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`查询游玩点失败: ${error.message}`);
  return (data as PoiRow | null) ?? null;
}

export async function getPoiCard(id: number, origin: LatLng | null): Promise<PoiCard | null> {
  const row = await getPoiRow(id);
  return row ? toCard(row, origin) : null;
}

/** 按名称（可选城市）查找库内游玩点，高等级优先，返回首条；找不到返回 null */
export async function findPoiByName(name: string, city?: string | null): Promise<PoiRow | null> {
  const client = getSupabaseClient();
  const n = name.replace(/[,()%]/g, "").trim();
  if (!n) return null;
  let q = client
    .from("pois")
    .select("*")
    .ilike("name", `%${n}%`)
    .order("poi_level", { ascending: false, nullsFirst: false })
    .limit(1);
  const c = city?.replace(/[,()%]/g, "").trim();
  if (c) q = q.ilike("city", `%${c}%`);
  const { data } = await q;
  return ((data ?? [])[0] as PoiRow | undefined) ?? null;
}

/** 灵感图主题攻略：按关键词/城市匹配库内推荐游玩点（命中打分排序，最多 limit 条；排除自定义点） */
export async function matchPoisForInspiration(
  keywords: string[],
  cities: string[],
  limit = 3,
): Promise<PoiRow[]> {
  const client = getSupabaseClient();
  const scores = new Map<number, { row: PoiRow; score: number }>();
  const bump = (rows: PoiRow[], weight: number): void => {
    for (const row of rows) {
      const cur = scores.get(row.id);
      if (cur) cur.score += weight;
      else scores.set(row.id, { row, score: weight });
    }
  };
  const kws = keywords.map((k) => k.replace(/[,()%]/g, "").trim()).filter((k) => k.length >= 2).slice(0, 6);
  const cts = cities.map((c) => c.replace(/[,()%]/g, "").trim()).filter((c) => c.length >= 2).slice(0, 2);
  for (const kw of kws) {
    const { data } = await client
      .from("pois")
      .select("*")
      .neq("source", "custom")
      .or(`name.ilike.%${kw}%,description.ilike.%${kw}%`)
      .limit(8);
    bump((data ?? []) as PoiRow[], 2);
  }
  for (const city of cts) {
    const { data } = await client
      .from("pois")
      .select("*")
      .neq("source", "custom")
      .ilike("city", `%${city}%`)
      .limit(8);
    bump((data ?? []) as PoiRow[], 1);
  }
  return [...scores.values()].sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.row);
}

/** 城市主题故事漫游：按城市取库内推荐游玩点（排除自定义点，高等级优先，最多 limit 条） */
export async function listPoisByCity(city: string, limit = 8): Promise<PoiRow[]> {
  const client = getSupabaseClient();
  const c = city.replace(/[,()%]/g, "").trim();
  if (!c) return [];
  const { data, error } = await client
    .from("pois")
    .select("*")
    .neq("source", "custom")
    .ilike("city", `%${c}%`)
    .order("poi_level", { ascending: false, nullsFirst: false })
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data ?? []) as PoiRow[];
}

/** 数据库中距离某个坐标最近的游玩点城市（兜底城市推导），超过 maxKm 返回 null */
export async function nearestPoiCity(origin: LatLng, maxKm = 80): Promise<string | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("pois")
    .select("city, lat, lng")
    .neq("source", "custom")
    .not("lat", "is", null)
    .limit(500);
  if (error || !data) return null;
  let best: { city: string; km: number } | null = null;
  for (const r of data as Array<{ city: string; lat: string | null; lng: string | null }>) {
    const lat = num(r.lat);
    const lng = num(r.lng);
    if (lat == null || lng == null) continue;
    const km = haversineKm(origin, { lat, lng });
    if (!best || km < best.km) best = { city: r.city, km };
  }
  return best && best.km <= maxKm ? best.city : null;
}

/* ------------------------------- 收藏 ------------------------------- */

/** 收藏（幂等） */
export async function addFavorite(userId: number, poiId: number): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client
    .from("favorites")
    .upsert({ user_id: userId, poi_id: poiId }, { onConflict: "user_id,poi_id", ignoreDuplicates: true });
  if (error) throw new Error(`收藏失败: ${error.message}`);
}

export async function removeFavorite(userId: number, poiId: number): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.from("favorites").delete().eq("user_id", userId).eq("poi_id", poiId);
  if (error) throw new Error(`取消收藏失败: ${error.message}`);
}

export async function listFavoriteIds(userId: number): Promise<number[]> {
  const client = getSupabaseClient();
  const { data, error } = await client.from("favorites").select("poi_id").eq("user_id", userId);
  if (error) return [];
  return (data ?? []).map((r) => r.poi_id as number);
}

/** 我的收藏列表（含游玩点信息与距离） */
export async function listFavorites(userId: number, origin: LatLng | null): Promise<PoiCard[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("favorites")
    .select("poi_id, created_at, pois (*)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`查询收藏失败: ${error.message}`);
  const cards: PoiCard[] = [];
  for (const r of data ?? []) {
    const row = (r as unknown as { pois?: PoiRow | null }).pois;
    if (row) {
      const c = toCard(row, origin);
      c.favorited = true;
      cards.push(c);
    }
  }
  return cards;
}

export type { PoiDetail };
