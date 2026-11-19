'use client';

interface ChipPickerProps {
  options: readonly string[];
  selected: string[];
  onChange: (next: string[]) => void;
  /** 多选模式（默认单选：再点已选项可取消） */
  multiple?: boolean;
  /** 多选上限 */
  max?: number;
}

/** 胶囊选项组：单选/多选点选，替代自由文本输入 */
export function ChipPicker({ options, selected, onChange, multiple = false, max }: ChipPickerProps) {
  const toggle = (opt: string): void => {
    if (multiple) {
      if (selected.includes(opt)) onChange(selected.filter((v) => v !== opt));
      else if (max == null || selected.length < max) onChange([...selected, opt]);
    } else {
      onChange(selected[0] === opt ? [] : [opt]);
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const active = selected.includes(opt);
        return (
          <button
            key={opt}
            type="button"
            aria-pressed={active}
            onClick={() => toggle(opt)}
            className={
              active
                ? 'flex h-9 items-center rounded-full bg-mint px-3 text-[12px] font-bold text-white shadow-[0_3px_10px_rgba(16,185,129,0.3)] transition active:scale-95'
                : 'flex h-9 items-center rounded-full bg-white px-3 text-[12px] font-semibold text-ink-soft transition active:scale-95'
            }
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}