'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Markdown } from '@/components/guide/markdown';
import { ApiError, decidePois } from '@/lib/api';
import { getTab, CUSTOM_TAB_KEY } from '@/lib/poi-categories';
import { cn } from '@/lib/utils';
import type { PoiCard } from '@/lib/types';

interface DecideSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 当前列表中的候选游玩点 */
  pois: PoiCard[];
  /** 选中某个候选 → 打开其详情 */
  onSelect: (id: number) => void;
}

const MAX_PICK = 4;

/** 出行偏好预设（多选，拼入 preference） */
const PREFERENCE_PRESETS = ['想拍照', '带娃', '避开人流', '美食优先', '休闲慢游', '预算有限', '亲子友好', '夜生活'];

/** 去哪玩决策助手：挑 2-4 个候选，AI 对比后给出明确推荐 */
export function DecideSheet({ open, onOpenChange, pois, onSelect }: DecideSheetProps) {
  const [selected, setSelected] = useState<number[]>([]);
  const [days, setDays] = useState(1);
  const [budget, setBudget] = useState('');
  const [prefChips, setPrefChips] = useState<string[]>([]);
  const [prefText, setPrefText] = useState('');
  const [phase, setPhase] = useState<'form' | 'result'>('form');
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const poisRef = useRef(pois);
  poisRef.current = pois;

  // 打开时重置：默认勾选列表前两个，可直接生成
  useEffect(() => {
    if (!open) return;
    setSelected(poisRef.current.slice(0, 2).map((p) => p.id));
    setPhase('form');
    setMarkdown(null);
    setError(null);
    setBusy(false);
    setPrefChips([]);
    setPrefText('');
  }, [open]);

  const selectedPois = useMemo(
    () => selected.map((id) => pois.find((p) => p.id === id)).filter((p): p is PoiCard => p != null),
    [selected, pois],
  );

  /** 从推荐开头「🏆 推荐：XXX」匹配候选名 */
  const recommended = useMemo(() => {
    if (!markdown) return null;
    const head = markdown.slice(0, 80);
    return selectedPois.find((p) => head.includes(p.name)) ?? null;
  }, [markdown, selectedPois]);

  const toggle = (id: number) => {
    setSelected((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      if (cur.length >= MAX_PICK) {
        toast.info(`最多选 ${MAX_PICK} 个候选对比`);
        return cur;
      }
      return [...cur, id];
    });
  };

  const doDecide = async () => {
    if (selected.length < 2 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const budgetNum = budget.trim() === '' ? NaN : Number(budget);
      const res = await decidePois({
        poi_ids: selected,
        days,
        budget: Number.isFinite(budgetNum) && budgetNum > 0 ? Math.round(budgetNum) : undefined,
        preference: [...prefChips, prefText.trim()].filter(Boolean).join('、') || undefined,
      });
      setMarkdown(res.markdown);
      setPhase('result');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'AI 对比失败，请稍后重试';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const emojiOf = (p: PoiCard) => (p.category_tab === CUSTOM_TAB_KEY ? '📍' : getTab(p.category_tab).emoji);

  return (
    <BottomSheet open={open} onClose={() => onOpenChange(false)} title="🤔 纠结去哪？AI 帮你选">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-clip px-5 pb-4 pt-1">
          {phase === 'form' ? (
            <>
              <p className="text-xs leading-relaxed text-ink-soft">
                在几个地方之间犹豫？勾选 2-{MAX_PICK} 个候选，告诉 AI 你的时间和偏好，它会对比后给出明确推荐。
              </p>

              {/* 候选多选 */}
              <div className="rounded-2xl bg-white p-3.5 shadow-sm shadow-ink/[0.04]">
                <p className="mb-2 text-[13px] font-bold text-ink">
                  候选目的地 <span className="font-normal text-ink-soft">（已选 {selected.length}/{MAX_PICK}）</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {pois.map((p) => {
                    const active = selected.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggle(p.id)}
                        aria-pressed={active}
                        className={cn(
                          'max-w-full truncate rounded-full border px-3 py-1.5 text-[13px] font-semibold transition active:scale-95',
                          active
                            ? 'border-mint bg-mint/15 text-mint-deep'
                            : 'border-ink/10 bg-cream/50 text-ink-soft',
                        )}
                      >
                        {emojiOf(p)} {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 出行条件 */}
              <div className="space-y-2.5 rounded-2xl bg-white p-3.5 shadow-sm shadow-ink/[0.04]">
                <p className="text-[13px] font-bold text-ink">出行条件（帮 AI 更懂你）</p>
                <div>
                  <label className="mb-1.5 block text-xs text-ink-soft">游玩天数</label>
                  <div className="flex flex-wrap gap-2">
                    {[1, 2, 3, 4, 5].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDays(d)}
                        className={
                          days === d
                            ? 'h-10 min-w-[52px] flex-1 rounded-xl bg-mint text-sm font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                            : 'h-10 min-w-[52px] flex-1 rounded-xl bg-cream/70 text-sm font-semibold text-ink-soft transition active:scale-95'
                        }
                      >
                        {d} 天
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="w-16 shrink-0 text-xs text-ink-soft" htmlFor="decide-budget">人均预算</label>
                  <input
                    id="decide-budget"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="选填，单位元"
                    className="h-9 flex-1 rounded-xl border border-ink/10 bg-cream/40 px-2.5 text-sm text-ink outline-none placeholder:text-ink-soft/60 focus:border-mint"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-ink-soft">出行偏好（点选即可，可不填）</label>
                  <div className="flex flex-wrap gap-2">
                    {PREFERENCE_PRESETS.map((p) => {
                      const active = prefChips.includes(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPrefChips((c) => (c.includes(p) ? c.filter((x) => x !== p) : [...c, p]))}
                          aria-pressed={active}
                          className={
                            active
                              ? 'h-9 min-w-[56px] flex-1 rounded-xl bg-mint text-xs font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                              : 'h-9 min-w-[56px] flex-1 rounded-xl bg-cream/70 text-xs font-semibold text-ink-soft transition active:scale-95'
                          }
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    maxLength={200}
                    value={prefText}
                    onChange={(e) => setPrefText(e.target.value)}
                    placeholder="或补充其他偏好（可选）…"
                    className="mt-2 h-9 w-full rounded-xl border border-ink/10 bg-cream/40 px-2.5 text-sm text-ink outline-none placeholder:text-ink-soft/60 focus:border-mint"
                  />
                </div>
              </div>

              {error && (
                <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-xs leading-relaxed text-coral">{error}</p>
              )}

              <button
                type="button"
                disabled={selected.length < 2 || busy}
                onClick={() => void doDecide()}
                className={cn(
                  'flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-bold text-white shadow-md transition active:scale-[0.98]',
                  selected.length < 2 || busy
                    ? 'bg-ink/15 shadow-none'
                    : 'bg-gradient-to-r from-mint to-mint-deep shadow-mint/30',
                )}
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" /> AI 对比中，约需十几秒…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4.5 w-4.5" />
                    {selected.length < 2 ? '至少勾选 2 个候选' : '让 AI 帮我选'}
                  </>
                )}
              </button>
              <p className="text-center text-[11px] text-ink-soft">AI 建议仅供参考，门票与开放信息以官方为准</p>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setPhase('form')}
                className="flex items-center gap-1 text-[13px] font-semibold text-mint-deep transition active:scale-95"
              >
                <ArrowLeft className="h-4 w-4" /> 重新选择候选
              </button>

              <div className="rounded-2xl bg-white p-4 shadow-sm shadow-ink/[0.04]">
                {markdown ? <Markdown text={markdown} /> : null}
              </div>

              {recommended && (
                <button
                  type="button"
                  onClick={() => onSelect(recommended.id)}
                  className="flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-mint to-mint-deep text-[15px] font-bold text-white shadow-md shadow-mint/30 transition active:scale-[0.98]"
                >
                  🏆 去「{recommended.name}」看看 →
                </button>
              )}

              <div className="flex flex-wrap gap-2">
                {selectedPois
                  .filter((p) => p.id !== recommended?.id)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelect(p.id)}
                      className="max-w-full truncate rounded-full border border-ink/10 bg-white px-3 py-1.5 text-xs font-semibold text-ink-soft transition active:scale-95"
                    >
                      {emojiOf(p)} 查看{p.name}
                    </button>
                  ))}
              </div>
              <p className="text-center text-[11px] text-ink-soft">AI 建议仅供参考，门票与开放信息以官方为准</p>
            </>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}