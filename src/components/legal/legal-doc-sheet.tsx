'use client';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { getLegalDoc } from '@/lib/agreement';

interface LegalDocSheetProps {
  open: boolean;
  doc: 'terms' | 'disclaimer';
  onClose: () => void;
}

/**
 * 《用户协议》/《免责声明》全文弹窗（底部抽屉，滚动阅读）
 */
export function LegalDocSheet({ open, doc, onClose }: LegalDocSheetProps) {
  const legal = getLegalDoc(doc);
  return (
    <BottomSheet open={open} onClose={onClose} title={legal.title} size="full">
      <div className="flex-1 overflow-y-auto px-5 pb-8">
        <p className="mb-3 text-[11px] text-ink-soft">
          版本 {legal.version} ｜ 更新日期 {legal.updatedAt}
        </p>
        <p className="mb-4 rounded-2xl bg-mint/8 px-4 py-3 text-[13px] leading-relaxed text-ink">
          {legal.intro}
        </p>
        <div className="space-y-5">
          {legal.sections.map((section) => (
            <section key={section.heading}>
              <h3 className="mb-1.5 text-[14px] font-bold text-ink">{section.heading}</h3>
              {section.paragraphs.map((p, i) => (
                <p key={i} className="mb-1.5 text-[13px] leading-relaxed text-ink-soft">
                  {p}
                </p>
              ))}
            </section>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full rounded-full bg-mint py-3 text-[15px] font-semibold text-white shadow-md transition active:scale-[0.97]"
        >
          我已阅读
        </button>
      </div>
    </BottomSheet>
  );
}
