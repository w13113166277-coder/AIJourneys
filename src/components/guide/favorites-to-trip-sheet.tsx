'use client';

/**
 * 收藏夹一键成行：勾选收藏游玩点 + 天数/预算/日期/偏好 → AI 串联地理顺路的多日行程 → 保存
 * 入口：我的 Tab「我的收藏」区块「一键成行」按钮
 */
import { useEffect, useState } from 'react';
import { Check, Loader2, MapPin, RefreshCw, Route, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { generateFromFavorites, saveGuide, type FavoritesTripResult } from '@/lib/api';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Markdown } from '@/components/guide/markdown';
import { PublicToggle } from '@/components/guide/guide-shared';
import { GUIDE_TAGS } from '@/lib/guide-tags';
import type { PoiCard } from '@/lib/types';
import { cn } from '@/lib/utils';

export function FavoritesToTripSheet({ open, favorites, onClose, onSaved }: {
  open: boolean;
  favorites: PoiCard[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [selected, setSelected] = useState<number[]>(() => favorites.map((f) => f.id));
  const [days, setDays] = useState(2);
  const [budget, setBudget] = useState('');
  const [travelDate, setTravelDate] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FavoritesTripResult | null>(null);
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);

  // 每次打开时按当前收藏重置勾选（收藏异步加载，useState 初值可能为空）
  useEffect(() => {
    if (open) {
      setSelected(favorites.map((f) => f.id));
      setResult(null);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = (id: number): void => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };
  const toggleTag = (key: string): void => {
    setTags((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : prev.length >= 3 ? prev : [...prev, key]));
  };
  const reset = (): void => {
    setResult(null);
    setError(null);
    setBusy(false);
  };

  const doGenerate = async (): Promise<void> => {
    if (busy) return;
    if (selected.length === 0) {
      setError('请至少勾选一个收藏游玩点');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const b = budget.trim() === '' ? null : Number(budget);
      const res = await generateFromFavorites({
        poi_ids: selected,
        days,
        budget: b != null && Number.isFinite(b) && b >= 0 ? Math.round(b) : null,
        travel_date: travelDate || undefined,
        tags: tags.length ? tags : undefined,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const doSave = async (): Promise<void> => {
    if (!result?.markdown || !result.title || result.pois.length === 0 || saving) return;
    setSaving(true);
    try {
      await saveGuide({
        poi_id: result.pois[0].id,
        title: result.title,
        content: result.markdown,
        source: 'ai',
        days: result.days,
        budget: result.budget,
        travel_date: travelDate || null,
        is_public: isPublic,
      });
      toast.success('收藏行程已保存');
      onSaved();
      reset();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="收藏夹一键成行" size="full">
      <div className="space-y-3 pb-4">
        <p className="text-[12px] leading-relaxed text-ink-soft">
          勾选收藏的游玩点，AI 按地理就近与游览节奏把它们串成一份多日行程，减少折返，附美食住宿与费用预估。
        </p>

        {!result && (
          <>
            {/* 收藏点勾选 */}
            <div>
              <p className="mb-1.5 flex items-center justify-between text-[12px] font-bold text-ink">
                <span>选择游玩点（{selected.length}/{favorites.length}）</span>
                <button
                  type="button"
                  onClick={() => setSelected(selected.length === favorites.length ? [] : favorites.map((f) => f.id))}
                  className="text-[11px] font-bold text-mint-deep"
                >
                  {selected.length === favorites.length ? '全不选' : '全选'}
                </button>
              </p>
              <div className="space-y-1.5">
                {favorites.map((poi) => {
                  const on = selected.includes(poi.id);
                  return (
                    <button
                      key={poi.id}
                      type="button"
                      onClick={() => toggle(poi.id)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition active:scale-[0.99]',
                        on ? 'border-mint/50 bg-mint/8' : 'border-ink/8 bg-white',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition',
                          on ? 'border-mint bg-mint text-white' : 'border-ink/25 bg-white',
                        )}
                      >
                        {on && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-bold text-ink">{poi.name}</span>
                        <span className="block truncate text-[11px] text-ink-soft">{poi.city}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 参数 */}
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-ink">行程天数</span>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={
                      days === d
                        ? 'h-10 min-w-[54px] flex-1 rounded-xl bg-mint text-sm font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                        : 'h-10 min-w-[54px] flex-1 rounded-xl bg-white text-sm font-semibold text-ink-soft transition active:scale-95'
                    }
                  >
                    {d} 天
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold text-ink">预算（元/人）</span>
                <input
                  value={budget}
                  onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ''))}
                  inputMode="numeric"
                  placeholder="选填"
                  className="h-10 w-full rounded-xl bg-white px-3 text-sm text-ink outline-none ring-mint/30 transition placeholder:text-ink/35 focus:ring-2"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold text-ink">出发日期</span>
                <input
                  type="date"
                  value={travelDate}
                  onChange={(e) => setTravelDate(e.target.value)}
                  className="h-10 w-full rounded-xl bg-white px-3 text-sm text-ink outline-none ring-mint/30 transition focus:ring-2"
                />
              </label>
            </div>

            {/* 偏好标签 */}
            <div>
              <p className="mb-1.5 text-[12px] font-bold text-ink">出行偏好（最多 3 个）</p>
              <div className="flex flex-wrap gap-1.5">
                {GUIDE_TAGS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => toggleTag(t.key)}
                    className={cn(
                      'h-7 rounded-full px-2.5 text-[11px] font-bold transition active:scale-95',
                      tags.includes(t.key) ? 'bg-mint text-white' : 'bg-ink/[0.05] text-ink-soft',
                    )}
                  >
                    {t.emoji} {t.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {error && <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-xs leading-relaxed text-coral">{error}</p>}

        {!result && (
          <button
            type="button"
            disabled={busy || selected.length === 0}
            onClick={() => void doGenerate()}
            className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-mint text-sm font-bold text-ink shadow-mint transition active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> AI 正在串联收藏行程…
              </>
            ) : (
              <>
                <Route className="h-4 w-4" /> 一键生成行程
              </>
            )}
          </button>
        )}

        {result && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {result.pois.map((p, i) => (
                <span
                  key={p.id}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold',
                    i === 0 ? 'bg-mint/15 text-mint-deep' : 'bg-ink/[0.05] text-ink-soft',
                  )}
                >
                  <MapPin className="h-3 w-3 shrink-0" /> {p.name}
                </span>
              ))}
            </div>

            {result.markdown && (
              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <Markdown text={result.markdown} />
              </div>
            )}

            <PublicToggle checked={isPublic} onChange={setIsPublic} />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={reset}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-ink/[0.05] text-sm font-bold text-ink transition active:scale-[0.98]"
              >
                <RefreshCw className="h-4 w-4" /> 重新选择
              </button>
              <button
                type="button"
                disabled={saving || !result.markdown}
                onClick={() => void doSave()}
                className="flex h-11 flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-mint text-sm font-bold text-ink shadow-mint transition active:scale-[0.98] disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                保存行程攻略
              </button>
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}