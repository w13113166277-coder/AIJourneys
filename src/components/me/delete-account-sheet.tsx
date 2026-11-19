'use client';

import { useState } from 'react';
import { AlertTriangle, Loader2, FileText, Heart, Star, MessageSquare, Users } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';

interface DeleteAccountSheetProps {
  open: boolean;
  /** 取消（关闭弹窗，不注销） */
  onClose: () => void;
  /** 确认注销（执行删除 + 退出登录；抛错则不关闭） */
  onConfirm: () => Promise<void>;
}

/** 注销账号前将被删除的数据清单 */
const DELETE_ITEMS = [
  { icon: FileText, text: '我创建的攻略（AI 攻略 / 自定义攻略）' },
  { icon: Heart, text: '我的收藏与点赞' },
  { icon: Star, text: '旅行评价与攻略评论' },
  { icon: MessageSquare, text: '群聊消息与留言' },
  { icon: Users, text: '我发起的旅行（将自动解散）' },
] as const;

/**
 * 注销账号二次确认弹窗：明确告知删除范围与不可恢复性，防止误触
 */
export function DeleteAccountSheet({ open, onClose, onConfirm }: DeleteAccountSheetProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleConfirm(): Promise<void> {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await onConfirm();
      // 成功：父组件已完成删除 + 退出登录，这里只负责关闭
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '注销失败，请稍后重试');
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="注销账号" size="auto">
      <div className="flex-1 overflow-y-auto px-5 pb-6">
        <div className="mb-4 flex items-center gap-2 rounded-2xl bg-coral/10 px-4 py-3">
          <AlertTriangle className="h-5 w-5 shrink-0 text-coral" />
          <p className="text-[13px] font-semibold text-ink">此操作不可恢复，请谨慎确认</p>
        </div>

        <p className="mb-2 px-1 text-[13px] font-bold text-ink">注销后将永久删除：</p>
        <div className="space-y-1.5">
          {DELETE_ITEMS.map(({ icon: Icon, text }) => (
            <div key={text} className="flex items-center gap-2.5 rounded-xl bg-white px-3.5 py-2.5 shadow-sm">
              <Icon className="h-4 w-4 shrink-0 text-ink-soft" />
              <span className="text-[13px] text-ink-soft">{text}</span>
            </div>
          ))}
        </div>

        <p className="mt-3 rounded-xl bg-sun/10 px-3.5 py-2.5 text-[12px] leading-relaxed text-[#92600A]">
          注销后你的手机号将从当前账号解绑；积分、等级、实名信息等账号资料将一并清除，且无法找回。
        </p>

        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-coral/10 px-3.5 py-2.5 text-[12px] font-medium text-coral">
            {error}
          </p>
        )}

        <div className="mt-4 space-y-2.5">
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={busy}
            className="flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-coral text-[15px] font-semibold text-white shadow-md transition active:scale-[0.97] disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busy ? '正在注销…' : '确认注销账号'}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="h-12 w-full rounded-full bg-white text-[15px] font-semibold text-ink-soft shadow-sm transition active:scale-[0.97] disabled:opacity-60"
          >
            取消
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
