'use client';

/**
 * 灵感图变主题攻略：上传一张旅行氛围图 → qwen-vl 审美解构 → 匹配库内游玩点 → 生成主题攻略 → 保存
 * 入口：攻略 Tab 顶部「灵感图变攻略」横幅
 */
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { ImagePlus, Loader2, MapPin, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { guideFromInspiration, saveGuide, type InspirationResult } from '@/lib/api';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Markdown } from '@/components/guide/markdown';
import { PublicToggle, compressImage } from '@/components/guide/guide-shared';
import type { CurrentUser } from '@/lib/types';

export function InspirationSheet({ open, user, onClose, onRequireLogin, onSaved }: {
  open: boolean;
  user: CurrentUser | null;
  onClose: () => void;
  onRequireLogin: () => void;
  onSaved: () => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [days, setDays] = useState(2);
  const [budget, setBudget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InspirationResult | null>(null);
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = (): void => {
    setPreview(null);
    setResult(null);
    setError(null);
    setBusy(false);
  };

  const onPick = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setResult(null);
    try {
      setPreview(await compressImage(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片读取失败');
    }
  };

  const doGenerate = async (): Promise<void> => {
    if (!preview || busy) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const b = budget.trim() === '' ? null : Number(budget);
      const res = await guideFromInspiration(preview, days, b != null && Number.isFinite(b) && b >= 0 ? Math.round(b) : null);
      setResult(res);
      if (res.pois.length === 0) toast.info('已解构氛围，但未找到匹配的目的地');
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const doSave = async (): Promise<void> => {
    if (!result?.markdown || !result.title || result.pois.length === 0 || saving) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setSaving(true);
    try {
      await saveGuide({
        poi_id: result.pois[0].id,
        title: result.title,
        content: result.markdown,
        source: 'ai',
        days: result.days,
        budget: result.budget,
        is_public: isPublic,
      });
      toast.success('主题攻略已保存');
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
    <BottomSheet open={open} onClose={onClose} title="灵感图变主题攻略" size="full">
      <div className="space-y-3 pb-4">
        <p className="text-[12px] leading-relaxed text-ink-soft">
          上传一张心仪的旅行氛围图（风景/古镇/海岛…），AI 解构它的美学氛围，匹配库内目的地，生成一份有审美质感的主题攻略。
        </p>

        {/* 选图区 */}
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void onPick(e)} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex min-h-[140px] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed border-mint/40 bg-mint/5 p-3 transition active:scale-[0.99]"
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="灵感图预览" className="max-h-[240px] w-auto rounded-xl object-contain" />
          ) : (
            <>
              <ImagePlus className="h-10 w-10 text-mint-deep" strokeWidth={1.6} />
              <span className="text-sm font-bold text-ink">选择灵感图</span>
              <span className="text-[11px] text-ink-soft">风景照 / 古镇 / 海岛 / 雪山…  JPEG·PNG·WebP</span>
            </>
          )}
        </button>

        {/* 参数 */}
        {!result && (
          <div className="space-y-3">
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-ink">行程天数</span>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5].map((d) => (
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
          </div>
        )}

        {error && <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-xs leading-relaxed text-coral">{error}</p>}

        {/* 生成按钮 */}
        {!result && (
          <button
            type="button"
            disabled={!preview || busy}
            onClick={() => void doGenerate()}
            className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-mint text-sm font-bold text-ink shadow-mint transition active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> AI 正在解构氛围并匹配目的地…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" /> 解构并生成主题攻略
              </>
            )}
          </button>
        )}

        {/* 结果 */}
        {result && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-gradient-to-br from-mint/10 to-sky/10 p-3">
              <p className="text-[14px] font-extrabold text-ink">「{result.vibe.vibe}」</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] font-bold">
                {result.vibe.mood && <span className="rounded-full bg-white/70 px-2 py-0.5 text-mint-deep">{result.vibe.mood}</span>}
                {result.vibe.season && <span className="rounded-full bg-white/70 px-2 py-0.5 text-sky">{result.vibe.season}</span>}
                {result.vibe.palette && <span className="rounded-full bg-white/70 px-2 py-0.5 text-amber-700">{result.vibe.palette}</span>}
                {result.vibe.elements.map((el) => (
                  <span key={el} className="rounded-full bg-white/70 px-2 py-0.5 text-ink-soft">{el}</span>
                ))}
              </div>
            </div>

            {result.pois.length === 0 ? (
              <div className="rounded-2xl bg-white p-4 text-center shadow-sm">
                <p className="text-sm font-bold text-ink">未找到匹配的目的地</p>
                <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
                  库内暂无与「{result.vibe.scene_keywords.join('、') || '画面氛围'}」匹配的游玩点，换一张图试试，或先去首页探索更多城市。
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2.5 rounded-2xl bg-white p-3 shadow-sm">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-mint/20 to-sky/20">
                    {result.pois[0].image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={result.pois[0].image} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xl">📍</div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 text-[13px] font-bold text-ink">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-mint-deep" />
                      <span className="truncate">{result.pois[0].name}</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-soft">
                      {result.pois[0].city}
                      {result.pois.length > 1 && ` · 另匹配 ${result.pois.length - 1} 个顺路目的地`}
                    </p>
                  </div>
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
                    <RefreshCw className="h-4 w-4" /> 换一张
                  </button>
                  <button
                    type="button"
                    disabled={saving || !result.markdown}
                    onClick={() => void doSave()}
                    className="flex h-11 flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-mint text-sm font-bold text-ink shadow-mint transition active:scale-[0.98] disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {user ? '保存主题攻略' : '登录后保存'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}