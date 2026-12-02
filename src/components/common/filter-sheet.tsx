'use client';

import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { cn } from '@/lib/utils';

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterGroup {
  key: string;
  title: string;
  options: FilterOption[];
  /** 允许手动输入不在选项里的值（如城市） */
  allowCustom?: boolean;
  customPlaceholder?: string;
}

interface FilterSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  groups: FilterGroup[];
  /** 外部当前值：key → 选中值（null 表示不限） */
  value: Record<string, string | null>;
  onApply: (next: Record<string, string | null>) => void;
}

/**
 * 通用筛选抽屉：分组单选 chips（每组含「不限」），底部「重置 / 查看结果」。
 * 草稿状态在抽屉内维护，点「查看结果」才回传给列表，避免每点一个条件就重新请求。
 */
export function FilterSheet({ open, onClose, title, groups, value, onApply }: FilterSheetProps) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [customInputs, setCustomInputs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const next: Record<string, string> = {};
    const inputs: Record<string, string> = {};
    for (const g of groups) {
      const v = value[g.key] ?? '';
      next[g.key] = v;
      // 已生效的值若不在选项里（手动输入的城市），回填到输入框便于修改
      inputs[g.key] = v && !g.options.some((o) => o.value === v) ? v : '';
    }
    setDraft(next);
    setCustomInputs(inputs);
    // 只在抽屉打开瞬间同步一次外部值；编辑过程中外部变化不应覆盖草稿
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = (key: string, v: string): void =>
    setDraft((prev) => ({ ...prev, [key]: prev[key] === v ? '' : v }));

  /** 手动输入的城市名：回车或点「使用」生效 */
  const commitCustom = (key: string): void => {
    const v = (customInputs[key] ?? '').trim();
    if (!v) return;
    setDraft((prev) => ({ ...prev, [key]: v }));
    setCustomInputs((prev) => ({ ...prev, [key]: v }));
  };

  const reset = (): void => {
    const empty: Record<string, string> = {};
    for (const g of groups) empty[g.key] = '';
    setDraft(empty);
    setCustomInputs(empty);
  };

  const apply = (): void => {
    const next: Record<string, string | null> = {};
    for (const g of groups) next[g.key] = draft[g.key] || null;
    onApply(next);
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={title} size="auto">
      <div className="px-4 pb-8 pt-1">
        {groups.map((g) => (
          <section key={g.key} className="mt-4 first:mt-1">
            <h3 className="text-[12px] font-bold text-ink-soft">{g.title}</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <FilterChip active={!draft[g.key]} onClick={() => setDraft((prev) => ({ ...prev, [g.key]: '' }))}>
                不限
              </FilterChip>
              {draft[g.key] && !g.options.some((o) => o.value === draft[g.key]) && (
                <FilterChip active onClick={() => setDraft((prev) => ({ ...prev, [g.key]: '' }))}>
                  {draft[g.key]}
                </FilterChip>
              )}
              {g.options.map((o) => (
                <FilterChip key={o.value} active={draft[g.key] === o.value} onClick={() => toggle(g.key, o.value)}>
                  {o.label}
                </FilterChip>
              ))}
            </div>
            {g.options.length === 0 && !g.allowCustom ? (
              <p className="mt-2 text-[11px] text-ink-soft/70">暂无可选内容</p>
            ) : null}
            {g.allowCustom ? (
              <div className="mt-2 flex items-center gap-2">
                <input
                  value={customInputs[g.key] ?? ''}
                  onChange={(e) => setCustomInputs((prev) => ({ ...prev, [g.key]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitCustom(g.key);
                    }
                  }}
                  placeholder={g.customPlaceholder ?? '手动输入'}
                  className="h-9 min-w-0 flex-1 rounded-full bg-ink/[0.04] px-3 text-[12px] text-ink outline-none placeholder:text-ink-soft/60"
                />
                <button
                  type="button"
                  onClick={() => commitCustom(g.key)}
                  className="h-9 shrink-0 rounded-full bg-white px-3 text-[12px] font-bold text-mint-deep ring-1 ring-mint/25 transition active:scale-95"
                >
                  使用
                </button>
              </div>
            ) : null}
          </section>
        ))}

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={reset}
            className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink/[0.05] text-[14px] font-bold text-ink-soft transition active:scale-[0.98]"
          >
            <RotateCcw className="h-4 w-4" /> 重置
          </button>
          <button
            type="button"
            onClick={apply}
            className="h-12 flex-[2] rounded-full bg-gradient-to-r from-mint to-mint-deep text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.32)] transition active:scale-[0.98]"
          >
            查看结果
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex h-9 items-center rounded-full px-3.5 text-[12px] transition active:scale-95',
        active
          ? 'bg-mint font-bold text-white shadow-[0_3px_10px_rgba(16,185,129,0.3)]'
          : 'bg-white font-semibold text-ink-soft',
      )}
    >
      {children}
    </button>
  );
}
