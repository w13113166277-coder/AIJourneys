'use client';

import { useState } from 'react';
import { Loader2, Trophy } from 'lucide-react';
import { Markdown } from '@/components/guide/markdown';
import { PublicToggle } from '@/components/guide/guide-shared';
import type { GuidePlan, GuidePlansResult } from '@/lib/api';
import type { CurrentUser } from '@/lib/types';

interface GuidePlansProps {
  result: GuidePlansResult;
  saving: boolean;
  user: CurrentUser | null;
  isPublic: boolean;
  onTogglePublic: (v: boolean) => void;
  onSave: (plan: GuidePlan) => void;
  onBack: () => void;
}

/** 三方案对比结果：推荐横幅 + 对比表 + 三档切换浏览 + 保存选中方案 */
export function GuidePlans({ result, saving, user, isPublic, onTogglePublic, onSave, onBack }: GuidePlansProps) {
  const [activeKey, setActiveKey] = useState<GuidePlan['key']>(result.recommended);
  const active = result.plans.find((p) => p.key === activeKey) ?? result.plans[0];
  const rec = result.plans.find((p) => p.key === result.recommended);

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl bg-white p-4">
        {rec && (
          <div className="mb-3 rounded-2xl bg-mint/10 p-3.5 ring-1 ring-mint/25">
            <p className="flex items-center gap-1.5 text-[13px] font-bold text-mint-deep">
              <Trophy className="h-4 w-4" /> AI 推荐：{rec.emoji} {rec.label}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">{result.reason}</p>
          </div>
        )}

        <p className="mb-1.5 text-[13px] font-bold text-ink">📊 三档对比</p>
        <div className="mb-4 overflow-x-auto">
          <Markdown text={result.comparison} />
        </div>

        <div className="mb-3 flex gap-1.5">
          {result.plans.map((p) => {
            const isActive = p.key === active.key;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => setActiveKey(p.key)}
                className={
                  isActive
                    ? 'flex h-10 flex-1 items-center justify-center gap-1 rounded-full bg-mint text-[12px] font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                    : 'flex h-10 flex-1 items-center justify-center gap-1 rounded-full bg-ink/[0.05] text-[12px] font-semibold text-ink-soft transition active:scale-95'
                }
              >
                <span>{p.emoji}</span> {p.label}
                {p.key === result.recommended && <span className="text-[10px]">🏆</span>}
              </button>
            );
          })}
        </div>

        <h2 className="mb-2 text-base font-bold text-ink">{active.title}</h2>
        <Markdown text={active.markdown} />
      </div>

      <div className="shrink-0 pt-4">
        <PublicToggle checked={isPublic} onChange={onTogglePublic} className="mb-3" />
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-12 flex-1 rounded-full bg-white text-sm font-semibold text-ink-soft transition active:scale-[0.97]"
          >
            重新生成
          </button>
          <button
            type="button"
            onClick={() => onSave(active)}
            disabled={saving}
            className="h-12 flex-[2] rounded-full bg-gradient-to-r from-mint to-mint-deep text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition active:scale-[0.97] disabled:opacity-50"
          >
            {saving ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : user ? `保存「${active.label}」` : '登录后保存'}
          </button>
        </div>
      </div>
    </>
  );
}