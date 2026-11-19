'use client';

import { useState } from 'react';
import { ShieldAlert, UserX, HeartPulse, FileText } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { LegalDocSheet } from '@/components/legal/legal-doc-sheet';

interface SafetyConfirmSheetProps {
  open: boolean;
  /** 场景文案：发起旅行 / 参加旅行 */
  action: 'create' | 'join';
  /** 用户主动确认（继续提交） */
  onConfirm: () => void;
  /** 取消（中断操作） */
  onCancel: () => void;
}

/**
 * 发起/参加旅行前的安全提醒确认弹窗：
 * 防诈骗提醒 + 人身财产安全 + 免责声明，须主动确认才能继续
 */
export function SafetyConfirmSheet({ open, action, onConfirm, onCancel }: SafetyConfirmSheetProps) {
  const [doc, setDoc] = useState<'terms' | 'disclaimer' | null>(null);
  const actionText = action === 'create' ? '发起旅行' : '参加旅行';

  return (
    <>
      <BottomSheet open={open} onClose={onCancel} title="出行安全提醒" size="auto">
        <div className="flex-1 overflow-y-auto px-5 pb-6">
          <div className="mb-4 flex items-center gap-2 rounded-2xl bg-sun/10 px-4 py-3">
            <ShieldAlert className="h-5 w-5 shrink-0 text-sun" />
            <p className="text-[13px] font-semibold text-ink">
              {actionText}前，请花 30 秒读完这份安全提示
            </p>
          </div>

          <div className="space-y-3.5 text-[13px] leading-relaxed text-ink-soft">
            <section className="rounded-2xl bg-white px-4 py-3 shadow-sm">
              <h3 className="mb-1 flex items-center gap-1.5 text-[14px] font-bold text-ink">
                <UserX className="h-4 w-4 text-coral" />
                防诈骗提醒
              </h3>
              <p>
                警惕任何形式的私下转账、借款、垫付费用、索要红包；对虚假身份、临时加价、不明链接保持警惕。
                费用分担建议当面结清并保留凭证，如遇可疑情况请立即终止行程并拨打 110 报警。
              </p>
            </section>

            <section className="rounded-2xl bg-white px-4 py-3 shadow-sm">
              <h3 className="mb-1 flex items-center gap-1.5 text-[14px] font-bold text-ink">
                <HeartPulse className="h-4 w-4 text-mint" />
                人身与财产安全
              </h3>
              <p>
                户外活动存在风险，请评估自身身体状况，建议自行购买旅游意外保险；将行程告知家人朋友、
                首次见面选择人多的公共场所集合；看管好证件财物，保持通讯畅通。
              </p>
            </section>

            <section className="rounded-2xl bg-white px-4 py-3 shadow-sm">
              <h3 className="mb-1 flex items-center gap-1.5 text-[14px] font-bold text-ink">
                <FileText className="h-4 w-4 text-sky" />
                免责声明
              </h3>
              <p>
                本平台仅提供信息撮合服务，不组织线下活动，不承担活动中的人身、财产风险与损失；
                参与约伴即视为已知悉并自愿承担相关风险。
              </p>
            </section>
          </div>

          <p className="mt-4 text-center text-[12px] text-ink-soft">
            继续{actionText}即表示你已阅读并同意
            <button
              type="button"
              className="mx-1 font-semibold text-mint underline underline-offset-2"
              onClick={() => setDoc('terms')}
            >
              《用户协议》
            </button>
            和
            <button
              type="button"
              className="mx-1 font-semibold text-mint underline underline-offset-2"
              onClick={() => setDoc('disclaimer')}
            >
              《免责声明》
            </button>
          </p>

          <div className="mt-4 space-y-2.5">
            <button
              type="button"
              onClick={onConfirm}
              className="w-full rounded-full bg-mint py-3 text-[15px] font-semibold text-white shadow-md transition active:scale-[0.97]"
            >
              我已知晓并同意，继续{actionText}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="w-full rounded-full bg-white py-3 text-[15px] font-semibold text-ink-soft shadow-sm transition active:scale-[0.97]"
            >
              取消
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* 协议全文（叠加在安全提醒之上） */}
      {doc && <LegalDocSheet open={doc !== null} doc={doc} onClose={() => setDoc(null)} />}
    </>
  );
}
