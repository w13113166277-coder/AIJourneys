/**
 * 旅行回忆录存储：行程结束后 AI 生成的图文回忆可保存到 trip_memories。
 * 每个旅行只保留一份（trip_id 唯一），再次保存即覆盖（updated_at 刷新）。
 */
import "server-only";
import { getSupabaseClient } from "@/storage/database/supabase-client";
import type { TripMemoryStats } from "@/server/trip-memory-service";

export interface SavedTripMemory {
  trip_id: number;
  title: string;
  markdown: string;
  stats: TripMemoryStats | null;
  saved_by: number | null;
  created_at: string;
  updated_at: string;
}

const COLUMNS = "trip_id, title, markdown, stats, saved_by, created_at, updated_at";

/** 读取某次旅行已保存的回忆录（未保存返回 null） */
export async function getTripMemory(tripId: number): Promise<SavedTripMemory | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("trip_memories")
    .select(COLUMNS)
    .eq("trip_id", tripId)
    .maybeSingle<SavedTripMemory>();
  if (error) {
    console.error("[trip-memory] 读取失败", { tripId, error });
    return null;
  }
  return data ?? null;
}

/** 保存/覆盖某次旅行的回忆录（trip_id 唯一约束 upsert） */
export async function saveTripMemory(
  tripId: number,
  savedBy: number,
  input: { title: string; markdown: string; stats?: TripMemoryStats | null },
): Promise<SavedTripMemory> {
  const client = getSupabaseClient();
  const now = new Date().toISOString();
  const { data, error } = await client
    .from("trip_memories")
    .upsert(
      {
        trip_id: tripId,
        title: input.title,
        markdown: input.markdown,
        stats: input.stats ?? null,
        saved_by: savedBy,
        updated_at: now,
      },
      { onConflict: "trip_id" },
    )
    .select(COLUMNS)
    .single<SavedTripMemory>();
  if (error || !data) {
    console.error("[trip-memory] 保存失败", { tripId, error });
    throw new Error("回忆录保存失败，请稍后重试");
  }
  return data;
}
