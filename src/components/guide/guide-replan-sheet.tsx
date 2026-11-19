'use client';

/**
 * 行程应急重排面板（行中突发一键重排剩余行程）
 * 仅作者可用：选突发类型 + 补充说明 + 影响范围 → AI 重排 → 预览 → 保存为新版本（旧内容自动存入历史）。
 */
import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, Siren, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Markdown } from '@/components/guide/markdown';
import { ApiError, replanGuide, updateMyGuide } from '@/lib/api';
import type { ReplanResult } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { GuideDetail } from '@/lib/types';

const QUICK_TAGS = [
  { emoji: '🚄', text: '高铁/航班误点，到达时间推迟了' },
  { emoji: '🚧', text: '想去的景点临时关闭/约不上票' },
  { emoji: '🌧️', text: '突然下雨/天气恶劣，户外行程受影响' },
  { emoji: '😮‍💨', text: '体力不支，走不动了，想轻松一点' },
  { emoji: '⛔', text: '道路封闭/交通管制，原定路线走不了' },
  { emoji: '⏰', text: '时间不够，只剩半天可以玩' },
];

/** 当前约束预设（多选，拼入 condition） */
const CONDITION_PRESETS = ['只想待在室内', '预算要再省一点', '缩短整体行程', '减少步行', '避开爬山', '早点结束'];

interface GuideReplanSheetProps {
  open: boolean;
  guide: GuideDetail | null;
  onClose: () => void;
  onSaved: () => void;
}

export function GuideReplanSheet({ open, guide, onClose, onSaved }: GuideReplanSheetProps) {
  const [note, setNote] = useState('');
  const [fromDay, setFromDay] = useState('');
  const [condChips, setCondChips] = useState<string[]>([]);
  const [condText, setCondText] = useState('');
  const [phase, setPhase] = useState<'form' | 'result'>('form');
  const [result, setResult] = useState<ReplanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNote('');
    setFromDay('');
    setCondChips([]);
    setCondText('');
    setPhase('form');
    setResult(null);
    setError(null);
    setBusy(false);
    setSaving(false);
  }, [open]);

  const doReplan = async () => {
    const disruption = note.trim();
    if (!disruption || busy || !guide) return;
    setBusy(true);
    setError(null);
    try {
      const res = await replanGuide({
        markdown: guide.content,
        disruption,
        from_day: fromDay ? Number(fromDay) : null,
        condition: [...condChips, condText.trim()].filter(Boolean).join('、') || null,
      });
      setResult(res);
      setPhase('result');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : '应急重排失败，请稍后重试';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const doSave = async () => {
    if (!result || !guide || saving) return;
    setSaving(true);
    try {
      await updateMyGuide(guide.id, { title: result.title, content: result.markdown });
      toast.success('已保存为重排版本，原内容存入历史');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : '保存失败，请稍后重试');
    } finally {
      setSaving(false);
    }
  };

  const dayOptions = guide?.days ? Array.from({ length: guide.days }, (_, i) => i + 1) : [];

  return (
    <BottomSheet open={open} onClose={onClose} title="🚨 行程应急重排" size="tall">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-clip px-5 pb-4 pt-1">
          {phase === 'form' ? (
            <>
              <p className="text-xs leading-relaxed text-ink-soft">
                旅途中遇到突发状况？告诉 AI 发生了什么，它会在尽量保留原计划的前提下，快速重排受影响的行程，给出可立即执行的替代安排。
              </p>

              <div className="rounded-2xl bg-white p-3.5 shadow-sm shadow-ink/[0.04]">
                <p className="mb-2 text-[13px] font-bold text-ink">遇到了什么状况？</p>
                <div className="flex flex-wrap gap-2">
                  {QUICK_TAGS.map((t) => (
                    <button
                      key={t.text}
                      type="button"
                      onClick={() => setNote(t.text)}
                      className="rounded-full border border-ink/10 bg-cream/50 px-3 py-1.5 text-[12px] font-semibold text-ink-soft transition active:scale-95"
                    >
                      {t.emoji} {t.text}
                    </button>
                  ))}
                </div>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={300}
                  rows={3}
                  placeholder="点上方标签快速填写，或直接描述，如：明天的高铁晚点 3 小时，下午的行程要往后挪"
                  className="mt-3 w-full resize-none rounded-xl bg-ink/[0.05] p-3 text-[13px] text-ink outline-none placeholder:text-ink/35 focus:bg-mint/10"
                />
              </div>

              <div className="space-y-2.5 rounded-2xl bg-white p-3.5 shadow-sm shadow-ink/[0.04]">
                <p className="text-[13px] font-bold text-ink">重排范围（选填）</p>
                <div>
                  <label className="mb-1.5 block text-xs text-ink-soft">从第几天起调整</label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setFromDay('')}
                      className={
                        fromDay === ''
                          ? 'h-9 min-w-[52px] flex-1 rounded-xl bg-mint text-xs font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                          : 'h-9 min-w-[52px] flex-1 rounded-xl bg-cream/70 text-xs font-semibold text-ink-soft transition active:scale-95'
                      }
                    >
                      全程
                    </button>
                    {dayOptions.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setFromDay(String(d))}
                        className={
                          fromDay === String(d)
                            ? 'h-9 min-w-[52px] flex-1 rounded-xl bg-mint text-xs font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                            : 'h-9 min-w-[52px] flex-1 rounded-xl bg-cream/70 text-xs font-semibold text-ink-soft transition active:scale-95'
                        }
                      >
                        第 {d} 天起
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-ink-soft">当前约束（点选即可，可不填）</label>
                  <div className="flex flex-wrap gap-2">
                    {CONDITION_PRESETS.map((c) => {
                      const active = condChips.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCondChips((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]))}
                          aria-pressed={active}
                          className={
                            active
                              ? 'h-9 min-w-[56px] flex-1 rounded-xl bg-mint text-xs font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                              : 'h-9 min-w-[56px] flex-1 rounded-xl bg-cream/70 text-xs font-semibold text-ink-soft transition active:scale-95'
                          }
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    maxLength={200}
                    value={condText}
                    onChange={(e) => setCondText(e.target.value)}
                    placeholder="或补充其他约束（可选）…"
                    className="mt-2 h-9 w-full rounded-xl border border-ink/10 bg-cream/40 px-2.5 text-sm text-ink outline-none placeholder:text-ink-soft/60 focus:border-mint"
                  />
                </div>
              </div>

              {error && <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-xs leading-relaxed text-coral">{error}</p>}

              <button
                type="button"
                disabled={!note.trim() || busy}
                onClick={() => void doReplan()}
                className={cn(
                  'flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-bold text-white shadow-md transition active:scale-[0.98]',
                  !note.trim() || busy ? 'bg-ink/15 shadow-none' : 'bg-gradient-to-r from-coral to-sun shadow-coral/30',
                )}
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" /> AI 正在重排，约需十几秒…
                  </>
                ) : (
                  <>
                    <Siren className="h-4.5 w-4.5" /> 一键重排剩余行程
                  </>
                )}
              </button>
              <p className="text-center text-[11px] text-ink-soft">重排结果需你确认后才会保存，原攻略自动存入历史可回退</p>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setPhase('form')}
                className="flex items-center gap-1 text-[13px] font-semibold text-mint-deep transition active:scale-95"
              >
                <ArrowLeft className="h-4 w-4" /> 重新描述状况
              </button>

              {result ? (
                <>
                  <div className="rounded-2xl bg-sun/10 p-3.5">
                    <p className="mb-1 text-[11px] font-bold text-amber-700">📋 调整说明</p>
                    <p className="text-[13px] leading-relaxed text-ink">{result.changes_summary}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-4 shadow-sm shadow-ink/[0.04]">
                    <Markdown text={result.markdown} />
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void doSave()}
                    className="flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-mint to-mint-deep text-[15px] font-bold text-white shadow-md shadow-mint/30 transition active:scale-[0.98] disabled:opacity-60"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="h-4.5 w-4.5 animate-spin" /> 保存中…
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4.5 w-4.5" /> 保存为重排版本
                      </>
                    )}
                  </button>
                  <p className="text-center text-[11px] text-ink-soft">保存后原内容会自动存入历史版本，可随时回退</p>
                </>
              ) : null}
            </>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}