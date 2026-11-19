'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { updateMyGuide } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { GuideDetail, GuideSummary } from '@/lib/types';

/** 编辑我的攻略：标题 / 内容 / 天数 / 预算 / 公开性 */
export function EditGuideSheet(props: {
  open: boolean;
  guide: GuideSummary | null;
  onClose: () => void;
  onSaved: (guide: GuideDetail) => void;
}) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [days, setDays] = useState('1');
  const [budget, setBudget] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // 打开时拉取详情（列表数据无 content）
  useEffect(() => {
    if (!props.open || !props.guide) return;
    setLoaded(false);
    void (async () => {
      try {
        const { fetchGuide } = await import('@/lib/api');
        const res = await fetchGuide(props.guide!.id);
        setTitle(res.guide.title);
        setContent(res.guide.content);
        setDays(String(res.guide.days));
        setBudget(res.guide.budget != null ? String(res.guide.budget) : '');
        setIsPublic(res.guide.is_public !== false);
        setLoaded(true);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '加载攻略失败');
        props.onClose();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.open, props.guide?.id]);

  const save = async (): Promise<void> => {
    if (!props.guide) return;
    if (!title.trim()) {
      toast.error('标题不能为空');
      return;
    }
    if (!content.trim()) {
      toast.error('内容不能为空');
      return;
    }
    const d = Number(days);
    if (!Number.isInteger(d) || d < 1 || d > 30) {
      toast.error('天数需为 1-30 的整数');
      return;
    }
    const b = budget.trim() ? Number(budget) : null;
    if (b != null && (!Number.isFinite(b) || b < 0)) {
      toast.error('预算无效');
      return;
    }
    setSaving(true);
    try {
      const res = await updateMyGuide(props.guide.id, {
        title: title.trim(),
        content,
        days: d,
        budget: b,
        is_public: isPublic,
      });
      props.onSaved(res.guide);
      toast.success('攻略已更新');
      props.onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={props.open} onClose={props.onClose} title="编辑攻略" size="full">
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4 pt-2">
          {!loaded ? (
            <p className="py-10 text-center text-xs text-ink-soft">加载中…</p>
          ) : (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-ink-soft">标题</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={128}
                  className="h-11 w-full rounded-xl border border-ink/10 bg-cream/60 px-3.5 text-sm font-semibold text-ink outline-none transition focus:border-mint"
                />
              </div>
              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="mb-1.5 block text-xs font-bold text-ink-soft">天数</label>
                  <input
                    value={days}
                    onChange={(e) => setDays(e.target.value.replace(/[^0-9]/g, ''))}
                    inputMode="numeric"
                    className="h-11 w-full rounded-xl border border-ink/10 bg-cream/60 px-3.5 text-sm font-semibold text-ink outline-none transition focus:border-mint"
                  />
                </div>
                <div className="flex-1">
                  <label className="mb-1.5 block text-xs font-bold text-ink-soft">预算（¥，选填）</label>
                  <input
                    value={budget}
                    onChange={(e) => setBudget(e.target.value.replace(/[^0-9]/g, ''))}
                    inputMode="numeric"
                    placeholder="选填"
                    className="h-11 w-full rounded-xl border border-ink/10 bg-cream/60 px-3.5 text-sm font-semibold text-ink outline-none transition focus:border-mint"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-ink-soft">攻略内容（Markdown）</label>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={14}
                  className="w-full resize-none rounded-xl border border-ink/10 bg-cream/60 px-3.5 py-2.5 font-mono text-xs leading-relaxed text-ink outline-none transition focus:border-mint"
                />
              </div>
              <button
                type="button"
                onClick={() => setIsPublic((v) => !v)}
                className="tap-highlight-none flex w-full items-center justify-between rounded-xl bg-ink/[0.04] px-4 py-3 transition active:scale-[0.99]"
              >
                <span className="text-left">
                  <span className="block text-sm font-bold text-ink">公开到攻略广场</span>
                  <span className="mt-0.5 block text-[11px] text-ink-soft">公开后其他用户可以看到、点赞和评论</span>
                </span>
                <span
                  className={cn(
                    'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                    isPublic ? 'bg-mint' : 'bg-ink/15',
                  )}
                >
                  <span
                    className={cn(
                      'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
                      isPublic ? 'left-[22px]' : 'left-0.5',
                    )}
                  />
                </span>
              </button>
            </>
          )}
        </div>
        <div className="shrink-0 px-5 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-2">
          <button
            type="button"
            disabled={saving || !loaded}
            onClick={() => void save()}
            className="tap-highlight-none h-12 w-full rounded-2xl bg-mint text-sm font-bold text-white shadow-[0_8px_20px_rgba(16,185,129,0.35)] transition active:scale-[0.98] disabled:opacity-60"
          >
            {saving ? '保存中…' : '保存修改'}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
