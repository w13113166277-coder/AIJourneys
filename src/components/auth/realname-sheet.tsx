'use client';

import { useState } from 'react';
import { BadgeCheck, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { startRealname } from '@/lib/api';
import { isValidIdCard } from '@/lib/validation';
import type { CurrentUser } from '@/lib/types';

interface RealnameSheetProps {
  open: boolean;
  onClose: () => void;
  user: CurrentUser | null;
  /** 认证完成回调（刷新用户态） */
  onVerified?: () => void;
  /** 触发场景提示（如「发起旅行需要实名认证」） */
  reason?: string;
}

/**
 * 实名认证弹层：
 * - 已实名：展示脱敏姓名 + 认证时间
 * - 未实名：姓名 + 身份证号表单 → 阿里云市场「身份证二要素」核验，一致即完成
 */
export function RealnameSheet({ open, onClose, user, onVerified, reason }: RealnameSheetProps): React.ReactElement {
  const [realName, setRealName] = useState('');
  const [certNo, setCertNo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const verified = user?.real_name_verified === true;

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const name = realName.trim();
    const no = certNo.trim();
    if (name.length < 2) {
      setError('请输入真实姓名');
      return;
    }
    if (!isValidIdCard(no)) {
      setError('身份证号格式不正确（18 位）');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await startRealname(name, no);
      onVerified?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '实名认证失败，请重试');
      setSubmitting(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="实名认证" size="auto">
      {verified ? (
        <div className="flex flex-col items-center px-1 pb-8 pt-4 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-mint/12">
            <BadgeCheck className="h-8 w-8 text-mint-deep" />
          </div>
          <p className="mt-4 text-base font-black text-ink">已完成实名认证</p>
          <p className="mt-2 text-sm text-ink-soft">{user?.real_name_masked}</p>
          {user?.real_name_verified_at && (
            <p className="mt-1 text-[11px] text-ink-soft">
              认证时间：{new Date(user.real_name_verified_at).toLocaleDateString('zh-CN')}
            </p>
          )}
          <button
            type="button"
            onClick={onClose}
            className="mt-6 w-full rounded-full bg-mint py-3.5 text-sm font-bold text-white transition active:scale-[0.97]"
          >
            好的
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="px-1 pb-6 pt-1">
          <div className="flex items-center gap-1.5 rounded-2xl bg-mint/10 px-3 py-2 text-[11px] font-medium leading-relaxed text-mint-deep">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            {reason ?? '实名信息仅用于出行安全核验，平台脱敏存储与展示'}
          </div>

          <label className="mb-1 mt-4 block text-xs font-bold text-ink">真实姓名</label>
          <input
            value={realName}
            onChange={(e) => setRealName(e.target.value)}
            maxLength={32}
            placeholder="与证件一致的姓名"
            className="h-12 w-full rounded-2xl border border-mint/20 bg-white px-4 text-sm font-medium text-ink outline-none transition focus:border-mint focus:ring-2 focus:ring-mint/15"
          />

          <label className="mb-1 mt-4 block text-xs font-bold text-ink">身份证号</label>
          <input
            value={certNo}
            onChange={(e) => setCertNo(e.target.value.replace(/[^\dXx]/g, '').slice(0, 18))}
            inputMode="text"
            placeholder="18 位身份证号"
            className="h-12 w-full rounded-2xl border border-mint/20 bg-white px-4 text-sm font-medium tracking-wide text-ink outline-none transition focus:border-mint focus:ring-2 focus:ring-mint/15"
          />

          {error && <div role="alert" className="mt-3 rounded-xl bg-coral/10 px-3 py-2 text-xs text-coral">{error}</div>}

          <button
            type="submit"
            disabled={submitting || realName.trim().length < 2 || !isValidIdCard(certNo.trim())}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-mint py-3.5 text-sm font-bold text-white shadow-[0_10px_26px_rgba(16,185,129,0.38)] transition active:scale-[0.97] disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {submitting ? '认证中…' : '提交认证'}
          </button>
          <p className="mt-3 text-center text-[11px] leading-relaxed text-ink-soft">
            姓名与证件号仅用于实名核验，展示时全程脱敏
          </p>
        </form>
      )}
    </BottomSheet>
  );
}
