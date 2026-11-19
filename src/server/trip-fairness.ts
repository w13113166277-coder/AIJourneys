/**
 * 公平会合点助手：比较各成员从出发点到集合点的公共交通耗时
 * - 成员在工具箱「会合」页设置出发点（GCJ-02）
 * - 高德路线规划（公交优先/步行降级）计算每人耗时，给出公平性结论与建议
 * - 进程内 60s 缓存（key=trip+集合点+出发点签名），避免重复调用高德
 */
import "server-only";
import { getTripRow } from "@/server/trips-repo";
import { getPoiRow } from "@/server/pois-repo";
import { listParticipantsWithDeparture } from "@/server/trip-tools-repo";
import { routeDurationSeconds } from "@/server/amap-service";

export interface FairnessMember {
  user_id: number | null;
  name: string;
  avatar_url: string | null;
  departure: { name: string; lat: number; lng: number } | null;
  /** 耗时（分钟，四舍五入）；null=未设置或无法计算 */
  duration_min: number | null;
  status: "ok" | "unset" | "unreachable";
}

export interface FairnessResult {
  gather: { place_name: string | null; lat: number | null; lng: number | null; at: string | null };
  members: FairnessMember[];
  summary: {
    computed: number;
    min_min: number | null;
    max_min: number | null;
    spread_min: number | null;
    avg_min: number | null;
    verdict: "fair" | "ok" | "unfair" | "unknown";
    suggestion: string;
  };
}

const cache = new Map<number, { sig: string; expires: number; data: FairnessResult }>();
const CACHE_TTL_MS = 60_000;

export async function computeTripFairness(tripId: number): Promise<FairnessResult | null> {
  const trip = await getTripRow(tripId);
  if (!trip) return null;
  const participants = await listParticipantsWithDeparture(tripId);
  const gatherLat = trip.gather_lat != null ? Number(trip.gather_lat) : null;
  const gatherLng = trip.gather_lng != null ? Number(trip.gather_lng) : null;
  const hasGather =
    gatherLat != null && gatherLng != null && Number.isFinite(gatherLat) && Number.isFinite(gatherLng);

  const sig = JSON.stringify([
    gatherLat,
    gatherLng,
    participants.map((p) => [p.user_id, p.depart_place_name, p.depart_lat, p.depart_lng]),
  ]);
  const hit = cache.get(tripId);
  if (hit && hit.sig === sig && hit.expires > Date.now()) return hit.data;

  const poi = await getPoiRow(trip.poi_id);
  const city = poi?.city ?? "杭州";

  const members: FairnessMember[] = [];
  for (const p of participants) {
    const lat = p.depart_lat != null ? Number(p.depart_lat) : null;
    const lng = p.depart_lng != null ? Number(p.depart_lng) : null;
    const hasDeparture =
      p.depart_place_name != null && lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng);
    if (!hasDeparture) {
      members.push({
        user_id: p.user_id,
        name: p.name,
        avatar_url: p.avatar_url,
        departure: null,
        duration_min: null,
        status: "unset",
      });
      continue;
    }
    let durationMin: number | null = null;
    if (hasGather) {
      const seconds = await routeDurationSeconds(
        { lng: lng as number, lat: lat as number },
        { lng: gatherLng as number, lat: gatherLat as number },
        city,
      );
      if (seconds != null) durationMin = Math.max(1, Math.round(seconds / 60));
      await new Promise((r) => setTimeout(r, 150));
    }
    members.push({
      user_id: p.user_id,
      name: p.name,
      avatar_url: p.avatar_url,
      departure: { name: p.depart_place_name as string, lat: lat as number, lng: lng as number },
      duration_min: durationMin,
      status: durationMin != null ? "ok" : "unreachable",
    });
  }

  const durations = members.map((m) => m.duration_min).filter((d): d is number => d != null);
  const computed = durations.length;
  let verdict: FairnessResult["summary"]["verdict"] = "unknown";
  let suggestion = "至少 2 位成员设置出发点并算出路线后，才能比较公平性。";
  let min: number | null = null;
  let max: number | null = null;
  let spread: number | null = null;
  let avg: number | null = null;
  if (computed >= 2) {
    min = Math.min(...durations);
    max = Math.max(...durations);
    spread = max - min;
    avg = Math.round(durations.reduce((a, b) => a + b, 0) / computed);
    if (spread <= 15) {
      verdict = "fair";
      suggestion = `大家耗时相差仅 ${spread} 分钟，会合点很公平，无需调整。`;
    } else if (spread <= 30) {
      verdict = "ok";
      suggestion = `最远与最近相差 ${spread} 分钟，略有差异但可接受；较远的成员可稍早出发。`;
    } else {
      verdict = "unfair";
      suggestion = `最远与最近相差 ${spread} 分钟，会合点偏向部分成员。建议换到更居中的地点，或请较远成员早出发/选更快交通。`;
    }
  } else if (computed === 1) {
    suggestion = "目前仅 1 位成员算出了耗时，等其他成员也设置出发点后再来比较。";
  }

  const data: FairnessResult = {
    gather: { place_name: trip.gather_place_name, lat: gatherLat, lng: gatherLng, at: trip.gather_at },
    members,
    summary: { computed, min_min: min, max_min: max, spread_min: spread, avg_min: avg, verdict, suggestion },
  };
  cache.set(tripId, { sig, expires: Date.now() + CACHE_TTL_MS, data });
  return data;
}