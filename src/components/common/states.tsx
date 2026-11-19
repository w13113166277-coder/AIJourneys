'use client';

import { Compass, RotateCw } from 'lucide-react';
import { Pressable } from './pressable';

/** 轻量震动反馈（仅原生 App 生效；Web 静默降级） */
export async function hapticLight(): Promise<void> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
      await Haptics.impact({ style: ImpactStyle.Light });
    }
  } catch {
    // 插件未安装 / Web 环境：忽略
  }
}

/** 空态：统一插画位 + 文案 + 可选行动按钮 */
export function EmptyState(props: {
  icon?: string;
  title: string;
  desc?: string;
  actionText?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-8 py-14 text-center">
      <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-mint/10 text-3xl">
        {props.icon ?? '🍃'}
      </div>
      <p className="text-[15px] font-semibold text-ink">{props.title}</p>
      {props.desc ? <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">{props.desc}</p> : null}
      {props.actionText && props.onAction ? (
        <Pressable
          onClick={props.onAction}
          className="mt-4 rounded-full bg-mint px-5 py-2 text-sm font-semibold text-white shadow-sm shadow-mint/30"
        >
          {props.actionText}
        </Pressable>
      ) : null}
    </div>
  );
}

/** 错误态：可重试 */
export function ErrorState(props: { title?: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center px-8 py-14 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-coral/10 text-coral">
        <Compass className="h-7 w-7" />
      </div>
      <p className="text-[15px] font-semibold text-ink">{props.title ?? '加载失败，请稍后再试'}</p>
      {props.onRetry ? (
        <Pressable
          onClick={props.onRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-mint/30 px-4 py-2 text-sm font-semibold text-mint-deep active:scale-[0.97]"
        >
          <RotateCw className="h-3.5 w-3.5" />
          重新加载
        </Pressable>
      ) : null}
    </div>
  );
}

/** 骨架块 */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-ink/[0.06] ${className}`} aria-hidden />;
}

/** 列表骨架屏 */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-4" aria-label="加载中">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-3 rounded-2xl border border-ink/5 bg-white p-3">
          <Skeleton className="h-20 w-20 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2 py-1">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
