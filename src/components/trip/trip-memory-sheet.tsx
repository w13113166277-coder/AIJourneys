'use client';

/**
 * 行后旅行回忆录：行程结束后，AI 聚合旅伴/账单/评价/群聊生成一篇有温度的回忆录。
 * 入口：我的行程 Tab 已结束行程卡「📜 旅行回忆录」。
 * 打开时优先读取已保存版本；新生成的内容可「保存回忆录」持久化（每个旅行一份，重复保存覆盖），
 * 也可导出为长图分享。
 */
import { useCallback, useEffect, useState } from 'react';
import { Check, ImageDown, Loader2, RefreshCw, Save, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Markdown } from '@/components/guide/markdown';
import { ErrorState } from '@/components/common/states';
import { ApiError, fetchTripMemory, generateTripMemory, saveTripMemory } from '@/lib/api';
import type { TripMemoryStats } from '@/lib/api';
import { downloadTripMemoryPoster } from '@/lib/guide-poster';
import type { MyTripItem } from '@/lib/types';

/** 页面展示用：已保存版本可能没有 stats 快照 */
interface MemoryView {
  title: string;
  markdown: string;
  stats: TripMemoryStats | null;
}

export function TripMemorySheet({ trip, onClose }: { trip: MyTripItem | null; onClose: () => void }) {
  const [view, setView] = useState<MemoryView | null>(null);
  /** 当前展示的内容是否已是保存过的版本 */
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const tripId = trip?.trip_id ?? null;

  const generate = useCallback(async () => {
    if (tripId == null) return;
    setBusy(true);
    setError(null);
    setView(null);
    setSaved(false);
    try {
      const res = await generateTripMemory(tripId);
      setView({ title: res.title, markdown: res.markdown, stats: res.stats });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '回忆录生成失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  }, [tripId]);

  /** 打开时先读已保存版本，没有才自动生成 */
  useEffect(() => {
    if (tripId == null) return;
    let cancelled = false;
    setView(null);
    setSaved(false);
    setError(null);
    setLoading(true);
    void (async () => {
      try {
        const { memory } = await fetchTripMemory(tripId);
        if (cancelled) return;
        if (memory) {
          setView({ title: memory.title, markdown: memory.markdown, stats: memory.stats });
          setSaved(true);
          setLoading(false);
        } else {
          setLoading(false);
          await generate();
        }
      } catch {
        if (cancelled) return;
        setLoading(false);
        await generate();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tripId, generate]);

  const onSave = async () => {
    if (!view || tripId == null || saved || saving) return;
    setSaving(true);
    try {
      await saveTripMemory(tripId, { title: view.title, markdown: view.markdown, stats: view.stats });
      setSaved(true);
      toast.success('回忆录已保存');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : '回忆录保存失败，请稍后重试');
    } finally {
      setSaving(false);
    }
  };

  const onExport = async () => {
    if (!view || !trip || exporting) return;
    setExporting(true);
    try {
      const msg = await downloadTripMemoryPoster({
        tripId: trip.trip_id,
        poiId: trip.poi_id,
        title: view.title,
        content: view.markdown,
        poiName: view.stats?.poi_name ?? trip.poi_name,
        poiCity: view.stats?.city ?? trip.city ?? null,
        departDate: view.stats?.depart_date ?? trip.depart_date,
        participantCount: view.stats?.participant_count ?? trip.participant_count,
        perPerson: view.stats?.per_person ?? null,
        authorName: trip.creator_name,
      });
      toast.success(msg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '长图生成失败');
    } finally {
      setExporting(false);
    }
  };

  const stats = view?.stats;

  return (
    <BottomSheet open={trip != null} onClose={onClose} title={`📜 旅行回忆录 · ${trip?.poi_name ?? ''}`} size="full">
      <div className="space-y-3 pb-4">
        {loading || busy ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-white py-12 shadow-sm">
            <Loader2 className="h-7 w-7 animate-spin text-mint-deep" />
            <p className="text-sm font-bold text-ink">{loading ? '正在打开你们的回忆录…' : 'AI 正在翻阅你们的旅程…'}</p>
            <p className="text-[11px] text-ink-soft">
              {loading ? '读取已保存的版本' : '聚合旅伴、账单、评价与群聊，约需十几秒'}
            </p>
          </div>
        ) : error ? (
          <ErrorState title={error} onRetry={() => void generate()} />
        ) : view ? (
          <>
            {stats && (
              <div className="flex flex-wrap gap-1.5">
                <span className="rounded-full bg-mint/12 px-2.5 py-1 text-[11px] font-bold text-mint-deep">👥 {stats.participant_count} 人同行</span>
                <span className="rounded-full bg-sun/15 px-2.5 py-1 text-[11px] font-bold text-amber-700">💰 人均 ¥{stats.per_person}</span>
                <span className="rounded-full bg-coral/10 px-2.5 py-1 text-[11px] font-bold text-coral">⭐ 好评 {stats.ratings.good}</span>
                <span className="rounded-full bg-sky/12 px-2.5 py-1 text-[11px] font-bold text-sky-700">💬 {stats.message_count} 条群聊</span>
                {saved && (
                  <span className="flex items-center gap-0.5 rounded-full bg-mint/15 px-2.5 py-1 text-[11px] font-bold text-mint-deep">
                    <Check className="h-3 w-3" /> 已保存
                  </span>
                )}
              </div>
            )}
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <Markdown text={view.markdown} />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={saved || saving}
                onClick={() => void onSave()}
                className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-mint to-mint-deep text-sm font-bold text-white shadow-md shadow-mint/30 transition active:scale-[0.98] disabled:from-ink/10 disabled:to-ink/10 disabled:text-ink-soft disabled:shadow-none"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : saved ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {saved ? '已保存' : '保存回忆录'}
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void onExport()}
                className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-ink/[0.05] text-sm font-bold text-ink transition active:scale-[0.98] disabled:opacity-60"
              >
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />} 保存长图
              </button>
            </div>
            <button
              type="button"
              onClick={() => void generate()}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl text-[13px] font-bold text-ink-soft transition active:scale-[0.98]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> 重新生成一版
            </button>
            <p className="flex items-center justify-center gap-1 text-center text-[11px] text-ink-soft">
              <Sparkles className="h-3 w-3" />
              {saved ? '已保存到这次旅行，旅伴打开也能看到' : '保存后会存到这次旅行，旅伴打开也能看到'}
            </p>
          </>
        ) : null}
      </div>
    </BottomSheet>
  );
}
