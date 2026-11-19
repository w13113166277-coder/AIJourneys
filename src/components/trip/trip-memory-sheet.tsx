'use client';

/**
 * 行后旅行回忆录：行程结束后，AI 聚合旅伴/账单/评价/群聊生成一篇有温度的回忆录。
 * 入口：我的行程 Tab 已结束行程卡「📜 旅行回忆录」。支持保存长图分享。
 */
import { useCallback, useEffect, useState } from 'react';
import { ImageDown, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Markdown } from '@/components/guide/markdown';
import { ErrorState } from '@/components/common/states';
import { ApiError, generateTripMemory } from '@/lib/api';
import type { TripMemoryResult } from '@/lib/api';
import { downloadTripMemoryPoster } from '@/lib/guide-poster';
import type { MyTripItem } from '@/lib/types';

export function TripMemorySheet({ trip, onClose }: { trip: MyTripItem | null; onClose: () => void }) {
  const [result, setResult] = useState<TripMemoryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const tripId = trip?.trip_id ?? null;

  const generate = useCallback(async () => {
    if (tripId == null) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await generateTripMemory(tripId);
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '回忆录生成失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  }, [tripId]);

  useEffect(() => {
    if (tripId != null) void generate();
  }, [tripId, generate]);

  const onExport = async () => {
    if (!result || !trip || exporting) return;
    setExporting(true);
    try {
      const msg = await downloadTripMemoryPoster({
        tripId: trip.trip_id,
        poiId: trip.poi_id,
        title: result.title,
        content: result.markdown,
        poiName: result.stats.poi_name,
        poiCity: result.stats.city,
        departDate: result.stats.depart_date,
        participantCount: result.stats.participant_count,
        perPerson: result.stats.per_person,
        authorName: trip.creator_name,
      });
      toast.success(msg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '长图生成失败');
    } finally {
      setExporting(false);
    }
  };

  const stats = result?.stats;

  return (
    <BottomSheet open={trip != null} onClose={onClose} title={`📜 旅行回忆录 · ${trip?.poi_name ?? ''}`} size="full">
      <div className="space-y-3 pb-4">
        {busy ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-white py-12 shadow-sm">
            <Loader2 className="h-7 w-7 animate-spin text-mint-deep" />
            <p className="text-sm font-bold text-ink">AI 正在翻阅你们的旅程…</p>
            <p className="text-[11px] text-ink-soft">聚合旅伴、账单、评价与群聊，约需十几秒</p>
          </div>
        ) : error ? (
          <ErrorState title={error} onRetry={() => void generate()} />
        ) : result ? (
          <>
            {stats && (
              <div className="flex flex-wrap gap-1.5">
                <span className="rounded-full bg-mint/12 px-2.5 py-1 text-[11px] font-bold text-mint-deep">👥 {stats.participant_count} 人同行</span>
                <span className="rounded-full bg-sun/15 px-2.5 py-1 text-[11px] font-bold text-amber-700">💰 人均 ¥{stats.per_person}</span>
                <span className="rounded-full bg-coral/10 px-2.5 py-1 text-[11px] font-bold text-coral">⭐ 好评 {stats.ratings.good}</span>
                <span className="rounded-full bg-sky/12 px-2.5 py-1 text-[11px] font-bold text-sky-700">💬 {stats.message_count} 条群聊</span>
              </div>
            )}
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <Markdown text={result.markdown} />
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={exporting}
                onClick={() => void onExport()}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-mint to-mint-deep text-sm font-bold text-white shadow-md shadow-mint/30 transition active:scale-[0.98] disabled:opacity-60"
              >
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />} 保存长图
              </button>
              <button
                type="button"
                onClick={() => void generate()}
                className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-ink/[0.05] px-4 text-sm font-bold text-ink transition active:scale-[0.98]"
              >
                <RefreshCw className="h-4 w-4" /> 重新生成
              </button>
            </div>
            <p className="flex items-center justify-center gap-1 text-center text-[11px] text-ink-soft">
              <Sparkles className="h-3 w-3" /> 回忆录由 AI 基于真实行程资料撰写，仅供珍藏
            </p>
          </>
        ) : null}
      </div>
    </BottomSheet>
  );
}