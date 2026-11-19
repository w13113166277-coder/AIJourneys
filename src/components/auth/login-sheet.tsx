'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Loader2, Sparkles, Dices, FlaskConical, MessageSquareText, ChevronLeft, Rocket } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { fetchAuthConfig, devLogin, demoLogin, sendSmsCode, verifySmsCode, gotoAlipayLogin, fetchAlipayAuthInfo, alipayAppLogin, type AuthConfig } from '@/lib/api';
import { alipayAuth } from '@/lib/native-alipay';
import type { CurrentUser } from '@/lib/types';

interface LoginSheetProps {
  open: boolean;
  onClose: () => void;
  /** 登录成功回调（刷新用户态、关闭弹层） */
  onLogin?: (user: CurrentUser) => void;
  /** 社交登录后尚未绑定手机号（弹出绑定手机号） */
  onNeedBindPhone?: () => void;
}

type Mode = 'loading' | 'main' | 'sms' | 'simulate';

/* ========================================================================
 * 支付宝授权登录入口（默认推荐）：未配置时禁用并提示「即将开放」
 * ====================================================================== */
function AlipayButton({ configured, onLogin, onNeedBindPhone }: { configured: boolean; onLogin?: (user: CurrentUser) => void; onNeedBindPhone?: () => void }): React.ReactElement {
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  if (!configured) {
    return (
      <div>
        <button
          type="button"
          disabled
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#1677FF]/40 py-3.5 text-sm font-bold text-white"
        >
          <AlipayIcon className="h-5 w-5" />
          支付宝一键登录
        </button>
        <p className="mt-2 text-center text-[11px] leading-relaxed text-ink-soft">
          支付宝登录即将开放，请先用手机号验证码登录
        </p>
      </div>
    );
  }
  const handleAlipay = async (): Promise<void> => {
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      if (Capacitor.isNativePlatform()) {
        // 原生：唤起支付宝 App 授权 → auth_code 换会话
        const { auth_info } = await fetchAlipayAuthInfo();
        const authCode = await alipayAuth(auth_info);
        const res = await alipayAppLogin(authCode);
        onLogin?.(res.user);
        if (res.need_bind_phone) onNeedBindPhone?.();
      } else {
        // web：H5 网页授权兜底
        gotoAlipayLogin('/', true);
      }
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : '支付宝登录失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <div>
      <button
        type="button"
        onClick={() => void handleAlipay()}
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-[#1677FF] py-3.5 text-sm font-bold text-white shadow-[0_10px_26px_rgba(22,119,255,0.35)] transition active:scale-[0.97] disabled:opacity-60"
      >
        <AlipayIcon className="h-5 w-5" />
        {submitting ? '正在唤起支付宝…' : '支付宝一键登录'}
      </button>
      {error && <p role="alert" className="mt-2 text-center text-[11px] font-medium text-coral">{error}</p>}
    </div>
  );
}

/** 支付宝品牌图标（简化版「支」字圆标） */
function AlipayIcon({ className }: { className?: string }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M21.4 15.5c-1.8-.7-4-1.6-6.4-2.4.7-1.3 1.2-2.8 1.6-4.4h-4V7h4.6V6h-4.6V4.3c0-.2-.2-.3-.4-.3h-1.7V6H5.9v1h4.6v1.7h-4v1h7.3c-.3 1-.7 2-1.2 2.9-2.1-.6-4.4-.9-5.6-.9-3.3 0-4.1 1.8-4 3 .2 2 2 2.9 3.9 2.9 2.5 0 4.9-1.3 6.8-3.2 2.1.9 4.3 1.9 6.1 2.7l1.6-2.6ZM6.7 17.3c-2.3 0-2.7-1.3-2.7-1.9 0-1.2 1.1-1.8 2.5-1.8 1.2 0 2.8.4 4.8 1.1-1.4 1.5-3 2.6-4.6 2.6Z" />
    </svg>
  );
}

/* ========================================================================
 * 一键体验（演示模式）：免注册登录为固定「演示用户」，预置演示数据
 * ====================================================================== */
function DemoEntryButton({ onLogin }: { onLogin: (user: CurrentUser) => void }): React.ReactElement {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleClick(): Promise<void> {
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const { user } = await demoLogin();
      onLogin(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : '进入演示模式失败，请重试');
      setSubmitting(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-coral to-[#f58a6b] py-3.5 text-sm font-bold text-white shadow-[0_10px_26px_rgba(242,107,94,0.35)] transition active:scale-[0.97] disabled:opacity-60"
      >
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
        {submitting ? '正在进入演示模式…' : '一键体验（演示模式）'}
      </button>
      <p className="mt-1.5 text-center text-[10.5px] text-ink-soft">无需注册，直接体验完整功能（预置演示攻略与旅行）</p>
      {error && <p role="alert" className="mt-1.5 text-center text-[11px] text-coral">{error}</p>}
    </div>
  );
}


/* ========================================================================
 * 短信验证码登录（默认方式）：手机号 → 60s 倒计时 → 验证码 → 登录
 * 阿里云短信未配置完整时服务端自动走 mock 验证码（面板会提示 dev_code）
 * ====================================================================== */
function SmsPanel({
  sms,
  onLogin,
}: {
  sms: { configured: boolean; mock: boolean };
  onLogin: (user: CurrentUser) => void;
}): React.ReactElement {
  const [phone, setPhone] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem('ai_travel_last_phone') ?? '';
    } catch {
      return '';
    }
  });
  const [code, setCode] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [devCode, setDevCode] = useState('');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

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

  const phoneValid = PHONE_RE.test(phone);

  async function handleSend(): Promise<void> {
    if (!phoneValid || countdown > 0 || sending) return;
    setError('');
    setSending(true);
    try {
      const result = await sendSmsCode(phone);
      startCountdown(result.retry_after > 0 ? result.retry_after : 60);
      if (result.mock && result.dev_code) {
        setDevCode(result.dev_code);
      } else {
        setDevCode('');
      }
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
      const { user } = await verifySmsCode(phone, code.trim());
      try {
        localStorage.setItem('ai_travel_last_phone', phone);
      } catch {
        // 忽略 localStorage 不可用
      }
      onLogin(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请重试');
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="px-1 pb-6 pt-1">
      <div className="flex items-center gap-1.5 rounded-2xl bg-mint/10 px-3 py-2 text-[11px] font-medium leading-relaxed text-mint-deep">
        <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
        手机号快捷登录，未注册的号码验证后将自动创建账号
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
          {countdown > 0 ? `${countdown}s 后重发` : sending ? '发送中…' : code ? '重新获取' : '获取验证码'}
        </button>
      </div>

      {devCode && (
        <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-sun/10 px-3 py-2 text-[11px] font-bold text-[#92600A]">
          <FlaskConical className="h-3.5 w-3.5 shrink-0" />
          开发模式验证码：{devCode}（正式环境将发送到手机短信）
        </div>
      )}
      {sms.mock && !devCode && (
        <div className="mt-3 rounded-xl bg-sun/10 px-3 py-2 text-[11px] leading-relaxed text-[#92600A]">
          短信服务处于模拟模式（未完成配置），点击获取验证码后将直接展示验证码
        </div>
      )}
      {!sms.configured && !sms.mock && (
        <div className="mt-3 rounded-xl bg-coral/10 px-3 py-2 text-[11px] leading-relaxed text-coral">
          短信服务暂不可用，请稍后再试或联系管理员
        </div>
      )}

      {error && <div role="alert" className="mt-3 rounded-xl bg-coral/10 px-3 py-2 text-xs text-coral">{error}</div>}

      <button
        type="submit"
        disabled={submitting || !phoneValid || code.trim().length < 4}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-mint py-3.5 text-sm font-bold text-white shadow-[0_10px_26px_rgba(16,185,129,0.38)] transition active:scale-[0.97] disabled:opacity-60"
      >
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        {submitting ? '登录中…' : '登录 / 注册'}
      </button>
      <p className="mt-3 text-center text-[11px] leading-relaxed text-ink-soft">
        验证码 5 分钟内有效，每日发送次数有限
      </p>
    </form>
  );
}

/* ========================================================================
 * 模拟登录（DEV）相关：昵称 / emoji / 配色 / 设备标识 / SVG 头像
 * 生产环境随 login_mode 自动停用，无需删除
 * ====================================================================== */
const DEV_NAME_PREFIX = ['旅行者', '背包客', '追风少年', '露营家', '看海的人', '山风', '云朵收集者', '野路子', '拾光旅人', '松果'];
const DEV_EMOJIS = ['🏕️', '⛺', '🥾', '🏔️', '🌊', '🏖️', '🌲', '🧭', '🎒', '🚴', '🌅', '🛶'];
const DEV_GRADIENTS: Array<[string, string]> = [
  ['#10B981', '#059669'],
  ['#F59E0B', '#F97316'],
  ['#38BDF8', '#0EA5E9'],
  ['#FB7185', '#F43F5E'],
  ['#34D399', '#22D3EE'],
  ['#A78BFA', '#8B5CF6'],
];
const DEV_KEY_STORAGE = 'qw_dev_key';
const PHONE_RE = /^1\d{10}$/;

function randomDevName(): string {
  const prefix = DEV_NAME_PREFIX[Math.floor(Math.random() * DEV_NAME_PREFIX.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}${num}`;
}

/** 同一浏览器复用一个稳定 devKey，保证反复模拟登录的是同一个测试用户 */
function getOrCreateDevKey(): string {
  try {
    const existed = window.localStorage.getItem(DEV_KEY_STORAGE);
    if (existed) return existed;
    const key = (window.crypto?.randomUUID?.().replace(/-/g, '') ??
      `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`).slice(0, 32);
    window.localStorage.setItem(DEV_KEY_STORAGE, key);
    return key;
  } catch {
    return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`.slice(0, 32);
  }
}

/** 生成 emoji + 渐变底的 SVG 圆头像 data URI（模拟登录默认头像，不依赖外链图片） */
function buildAvatarDataUri(emoji: string, colors: [string, string]): string {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'>` +
    `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>` +
    `<stop offset='0' stop-color='${colors[0]}'/><stop offset='1' stop-color='${colors[1]}'/>` +
    `</linearGradient></defs>` +
    `<rect width='128' height='128' rx='64' fill='url(#g)'/>` +
    `<text x='64' y='70' font-size='62' text-anchor='middle'>${emoji}</text>` +
    `</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function SimulatePanel({ onLogin }: { onLogin: (user: CurrentUser) => void }): React.ReactElement {
  const [devKey] = useState<string>(getOrCreateDevKey);
  const [nickname, setNickname] = useState<string>(randomDevName);
  const [phone, setPhone] = useState('');
  const [emojiIdx, setEmojiIdx] = useState(() => Math.floor(Math.random() * DEV_EMOJIS.length));
  const [colorIdx, setColorIdx] = useState(() => Math.floor(Math.random() * DEV_GRADIENTS.length));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const emoji = DEV_EMOJIS[emojiIdx];
  const colors = DEV_GRADIENTS[colorIdx];
  const avatarUrl = useMemo(() => buildAvatarDataUri(emoji, colors), [emoji, colors]);

  function shuffleAvatar(): void {
    setEmojiIdx(Math.floor(Math.random() * DEV_EMOJIS.length));
    setColorIdx(Math.floor(Math.random() * DEV_GRADIENTS.length));
  }

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const name = nickname.trim();
    if (!name) {
      setError('请输入昵称');
      return;
    }
    const trimmedPhone = phone.trim();
    if (trimmedPhone && !PHONE_RE.test(trimmedPhone)) {
      setError('手机号格式不正确（11 位）');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const { user } = await devLogin({
        dev_key: devKey,
        nickname: name,
        phone: trimmedPhone || undefined,
        avatar_url: avatarUrl,
      });
      onLogin(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : '模拟登录失败，请重试');
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="px-1 pb-6 pt-1">
      <div className="flex items-center gap-1.5 rounded-2xl bg-sun/10 px-3 py-2 text-[11px] font-medium leading-relaxed text-[#92600A]">
        <FlaskConical className="h-3.5 w-3.5 shrink-0" />
        开发测试模式：无需微信，填昵称即可登录，报名/手机号绑定等功能与正式登录完全一致
      </div>

      <div className="mt-5 flex flex-col items-center">
        <button
          type="button"
          onClick={shuffleAvatar}
          className="group relative h-20 w-20 rounded-full shadow-[0_10px_24px_rgba(16,185,129,0.3)] transition active:scale-95"
          style={{ background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})` }}
          aria-label="换一个头像"
        >
          <span className="flex h-full w-full items-center justify-center text-4xl">{emoji}</span>
          <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-mint text-white shadow">
            <Dices className="h-3.5 w-3.5" />
          </span>
        </button>
        <p className="mt-2 text-[11px] text-ink-soft">点头像可随机换一个</p>
      </div>

      <label className="mb-1 mt-4 block text-xs font-bold text-ink">昵称</label>
      <div className="relative">
        <input
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          maxLength={24}
          placeholder="给自己起个旅行昵称"
          className="h-12 w-full rounded-2xl border border-mint/20 bg-white px-4 pr-12 text-sm font-medium text-ink outline-none transition focus:border-mint focus:ring-2 focus:ring-mint/15"
        />
        <button
          type="button"
          onClick={() => setNickname(randomDevName())}
          className="absolute right-2 top-1/2 flex h-8 -translate-y-1/2 items-center gap-1 rounded-full bg-mint/10 px-2.5 text-[11px] font-bold text-mint-deep transition active:scale-95"
        >
          <Dices className="h-3 w-3" />
          随机
        </button>
      </div>

      <label className="mb-1 mt-4 block text-xs font-bold text-ink">
        手机号 <span className="font-normal text-ink-soft">（选填，首次报名时也能再绑）</span>
      </label>
      <input
        value={phone}
        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
        inputMode="numeric"
        placeholder="选填，报名时自动填充"
        className="h-12 w-full rounded-2xl border border-mint/20 bg-white px-4 text-sm font-medium tracking-wide text-ink outline-none transition focus:border-mint focus:ring-2 focus:ring-mint/15"
      />

      {error && <div role="alert" className="mt-3 rounded-xl bg-coral/10 px-3 py-2 text-xs text-coral">{error}</div>}

      <button
        type="submit"
        disabled={submitting || !nickname.trim()}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-mint py-3.5 text-sm font-bold text-white shadow-[0_10px_26px_rgba(16,185,129,0.38)] transition active:scale-[0.97] disabled:opacity-60"
      >
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        {submitting ? '登录中…' : '模拟登录'}
      </button>
    </form>
  );
}


/**
 * 登录弹层：手机号验证码登录/注册（未注册自动创建账号，随机昵称头像）+ 支付宝一键登录（唤起支付宝 App 授权）；
 * 开发环境 SIMULATE_LOGIN 开启时提供「开发者模拟登录」快捷入口；
 * 支付宝登录后若未绑定手机号会引导绑定手机号。
 */
export function LoginSheet({ open, onClose, onLogin, onNeedBindPhone }: LoginSheetProps): React.ReactElement {
  const [mode, setMode] = useState<Mode>('loading');
  const [config, setConfig] = useState<AuthConfig | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setMode('loading');
    fetchAuthConfig()
      .then((cfg: AuthConfig) => {
        if (cancelled) return;
        setConfig(cfg);
        setMode('main');
      })
      .catch(() => {
        if (!cancelled) {
          setConfig(null);
          setMode('main');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const title =
    mode === 'main'
      ? '登录 AI旅行'
      : mode === 'sms'
        ? '手机号登录'
        : mode === 'simulate'
          ? '模拟登录'
          : '登录';
  const smsState = config?.sms ?? { configured: false, mock: true };
  const alipayConfigured = config?.alipay?.configured ?? false;
  /** 支付宝登录入口开关：本轮暂时隐藏（代码保留，alipay_login_enabled=true 恢复） */
  const alipayEntryEnabled = config?.alipay_login_enabled === true;

  function handleLogin(user: CurrentUser): void {
    onLogin?.(user);
    onClose();
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={title} size="auto">
      {mode === 'loading' && (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-mint" />
        </div>
      )}

      {mode === 'main' && (
        <div className="px-1 pb-6 pt-1">
          {/* 主推：手机号验证码登录/注册（未注册自动创建账号） */}
          {config?.sms_login === true && (
            <>
              <button
                type="button"
                onClick={() => setMode('sms')}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-mint py-3.5 text-sm font-bold text-white shadow-[0_10px_26px_rgba(16,185,129,0.38)] transition active:scale-[0.97]"
              >
                <MessageSquareText className="h-4 w-4" />
                手机号验证码登录 / 注册
              </button>
              <p className="mt-2 text-center text-[11px] leading-relaxed text-ink-soft">
                未注册手机号验证后自动创建账号，随机生成昵称与头像
              </p>
            </>
          )}

          {/* 支付宝一键登录 */}
          {alipayEntryEnabled && (
            <div className="mt-4 space-y-2.5">
              <AlipayButton configured={alipayConfigured} onLogin={onLogin} onNeedBindPhone={onNeedBindPhone} />
            </div>
          )}

          {/* 一键体验：演示模式（免注册，预置演示数据） */}
          <div className="my-4 flex items-center gap-3">
            <span className="h-px flex-1 bg-black/8" />
            <span className="text-[11px] font-medium text-ink-soft">或</span>
            <span className="h-px flex-1 bg-black/8" />
          </div>
          <DemoEntryButton onLogin={handleLogin} />
        </div>
      )}
      {mode === 'sms' && <SmsPanel sms={smsState} onLogin={handleLogin} />}
      {mode === 'simulate' && <SimulatePanel onLogin={handleLogin} />}

      {mode !== 'loading' && (
        <div className="-mt-2 flex items-center justify-center gap-4 pb-5 text-[11px] font-medium">
          {mode !== 'main' && (
            <button
              type="button"
              onClick={() => setMode('main')}
              className="flex items-center gap-0.5 text-mint-deep transition active:scale-95"
            >
              <ChevronLeft className="h-3 w-3" />
              返回登录
            </button>
          )}
          {mode === 'main' && config?.simulate_login && (
            <button
              type="button"
              onClick={() => setMode('simulate')}
              className="flex items-center gap-1 text-ink-soft transition active:scale-95"
            >
              <FlaskConical className="h-3 w-3" />
              开发者模拟登录
            </button>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
