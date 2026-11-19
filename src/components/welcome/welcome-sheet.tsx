'use client';

import { useState } from 'react';
import { Loader2, LogIn, Rocket, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { demoLogin } from '@/lib/api';

interface WelcomeSheetProps {
  open: boolean;
  onClose: () => void;
  /** 演示模式登录成功后回调（刷新当前用户） */
  onDemoLogin: () => void;
  /** 打开登录面板（用户名密码 / 注册） */
  onOpenLogin: () => void;
}

const FEATURES = [
  {
    emoji: '🗺️',
    title: '智能发现',
    desc: '定位或搜索城市，AI 按「城市 + 分类」推荐周边真实游玩地，自动入库、毫秒级响应。',
    tone: 'from-sky/15 to-mint/15',
    ring: 'ring-sky/20',
  },
  {
    emoji: '✨',
    title: 'AI 攻略',
    desc: '一键流式生成攻略：三方案对比、大纲先行、截图变行程、灵感图、拍照讲解等 20+ 玩法。',
    tone: 'from-mint/15 to-mint-deep/10',
    ring: 'ring-mint/20',
  },
  {
    emoji: '🤝',
    title: '约伴同行',
    desc: '发起 / 加入旅行，集合点 + 集合时间，群聊、AA 账单、公平会合工具箱一站式同行。',
    tone: 'from-coral/15 to-sun/15',
    ring: 'ring-coral/20',
  },
] as const;

/** 首次进入的 3 屏价值引导：讲清「发现 → 规划 → 约伴」闭环，并把演示模式入口前置给评委 */
export function WelcomeSheet({ open, onClose, onDemoLogin, onOpenLogin }: WelcomeSheetProps) {
  const [submitting, setSubmitting] = useState(false);

  async function handleDemo(): Promise<void> {
    if (submitting) return;
    setSubmitting(true);
    try {
      await demoLogin();
      toast.success('已进入演示模式，欢迎体验！');
      onDemoLogin();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '进入演示模式失败，请重试');
      setSubmitting(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} size="full">
      <div className="flex h-full flex-col">
        {/* 品牌 hero */}
        <div className="relative -mx-5 -mt-1 overflow-hidden px-5 pb-6 pt-5">
          <div className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full bg-mint/15 blur-2xl" />
          <div className="pointer-events-none absolute -left-10 top-16 h-32 w-32 rounded-full bg-sky/15 blur-2xl" />
          <div className="relative">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-mint/12 px-3 py-1 text-[11px] font-bold text-mint-deep ring-1 ring-mint/20">
              <Sparkles className="h-3 w-3" /> 飞猪 AI 数据 · 阿里云百炼
            </div>
            <h2 className="mt-3 text-[26px] font-extrabold leading-tight tracking-tight text-ink">
              发现好玩的，
              <br />
              <span className="bg-gradient-to-r from-mint-deep to-sky bg-clip-text text-transparent">AI 帮你规划</span>，
              <br />
              找人一起出发
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
              智能推荐周边游玩地 → AI 生成攻略 → 约伴同行，一条链路玩转旅行。
            </p>
          </div>
        </div>

        {/* 三步价值卡 */}
        <div className="flex-1 space-y-3 overflow-y-auto overflow-x-clip overscroll-contain pb-2">
          {FEATURES.map((f, i) => (
            <div
              key={f.title}
              className={`flex gap-3.5 rounded-2xl bg-gradient-to-br ${f.tone} p-4 ring-1 ${f.ring}`}
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/80 text-2xl shadow-sm">
                {f.emoji}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[15px] font-bold text-ink">{f.title}</span>
                  <span className="rounded-full bg-ink/[0.06] px-1.5 py-0.5 text-[10px] font-bold text-ink-soft">
                    第 {i + 1} 步
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* CTA */}
        <div className="shrink-0 pt-3">
          <button
            type="button"
            onClick={() => void handleDemo()}
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-coral to-[#f58a6b] py-3.5 text-sm font-bold text-white shadow-[0_10px_26px_rgba(242,107,94,0.35)] transition active:scale-[0.97] disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
            {submitting ? '正在进入演示模式…' : '一键体验（演示模式）'}
          </button>
          <p className="mt-1.5 text-center text-[10.5px] text-ink-soft">
            无需注册，预置演示攻略与旅行，快速体验完整功能
          </p>
          <div className="mt-3 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-mint-deep transition active:scale-95"
            >
              <LogIn className="h-3.5 w-3.5" /> 登录 / 注册
            </button>
            <span className="h-3 w-px bg-ink/10" />
            <button
              type="button"
              onClick={onClose}
              className="text-[13px] font-medium text-ink-soft transition active:scale-95"
            >
              随便看看
            </button>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
