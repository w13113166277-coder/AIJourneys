'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, MessageSquareText, ShieldCheck } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { sendSmsCode, bindPhone } from '@/lib/api';
import { isValidPhone } from '@/lib/validation';

interface BindPhoneSheetProps {
  open: boolean;
  onClose: () => void;
  /** 绑定成功回调（刷新用户态） */
  onBound: (phone: string) => void;
  /** 'bind' 首次绑定（微信/支付宝登录后）；'change' 修改已绑定手机号 */
  mode?: 'bind' | 'change';
  /** 修改模式下默认带入的当前手机号 */
  defaultPhone?: string;
}

/**
 * 绑定/修改手机号弹层：复用短信验证码通道——手机号 → 60s 倒计时 → 验证码 → 确认绑定
 */
export function BindPhoneSheet({ open, onClose, onBound, mode = 'bind', defaultPhone = '' }: BindPhoneSheetProps): React.ReactElement {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (open) {
      setPhone(defaultPhone);
      setCode('');
      setError('');
    }
  }, [open, defaultPhone]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  function startCountdown(seconds: number): void {
    setCountdown(seconds);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
  }

  const phoneValid = isValidPhone(phone);

  async function handleSend(): Promise<void> {
    if (!phoneValid || countdown > 0 || sending) return;
    setError('');
    setSending(true);
    try {
      const result = await sendSmsCode(phone);
      startCountdown(result.retry_after > 0 ? result.retry_after : 60);
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码发送失败，请稍后重试');
    } finally {
      setSending(false);
    }
  }

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!phoneValid) {
      setError('请输入正确的 11 位手机号');
      return;
    }
    if (!/^\d{4,8}$/.test(code.trim())) {
      setError('请输入收到的短信验证码');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const result = await bindPhone(phone, code.trim());
      onBound(result.phone);
    } catch (err) {
      setError(err instanceof Error ? err.message : '绑定失败，请重试');
      setSubmitting(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={mode === 'change' ? '修改手机号' : '绑定手机号'} size="auto">
      <form onSubmit={handleSubmit} className="px-1 pb-6 pt-1">
        <div className="flex items-center gap-1.5 rounded-2xl bg-mint/10 px-3 py-2 text-[11px] font-medium leading-relaxed text-mint-deep">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          {mode === 'change' ? '输入新手机号并验证后即可更换，原号码自动解绑' : '绑定手机号后，报名出行与接收通知更方便（可随时跳过）'}
        </div>

        <label className="mb-1 mt-4 block text-xs font-bold text-ink">手机号</label>
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
          inputMode="numeric"
          placeholder="请输入 11 位手机号"
          className="h-12 w-full rounded-2xl border border-mint/20 bg-white px-4 text-sm font-medium tracking-wide text-ink outline-none transition focus:border-mint focus:ring-2 focus:ring-mint/15"
        />

        <label className="mb-1 mt-4 block text-xs font-bold text-ink">验证码</label>
        <div className="relative">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            placeholder="6 位验证码"
            className="h-12 w-full rounded-2xl border border-mint/20 bg-white px-4 pr-32 text-sm font-medium tracking-[0.3em] text-ink outline-none transition focus:border-mint focus:ring-2 focus:ring-mint/15"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={!phoneValid || countdown > 0 || sending}
            className="absolute right-2 top-1/2 flex h-8 -translate-y-1/2 items-center gap-1 rounded-full bg-mint/10 px-3 text-[11px] font-bold text-mint-deep transition active:scale-95 disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
            {countdown > 0 ? `${countdown}s 后重发` : sending ? '发送中…' : '获取验证码'}
          </button>
        </div>

        {error && <div role="alert" className="mt-3 rounded-xl bg-coral/10 px-3 py-2 text-xs text-coral">{error}</div>}

        <button
          type="submit"
          disabled={submitting || !phoneValid || code.trim().length < 4}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-mint py-3.5 text-sm font-bold text-white shadow-[0_10px_26px_rgba(16,185,129,0.38)] transition active:scale-[0.97] disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          {submitting ? (mode === 'change' ? '更换中…' : '绑定中…') : (mode === 'change' ? '确认更换' : '确认绑定')}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="mt-3 flex w-full items-center justify-center gap-1 text-center text-xs font-bold text-ink-soft transition active:scale-95"
        >
          <MessageSquareText className="h-3.5 w-3.5" />
          {mode === 'change' ? '取消' : '暂不绑定，以后再说'}
        </button>
      </form>
    </BottomSheet>
  );
}
