'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useHistoryLayer } from '@/hooks/use-history-layer';

/** 退场过渡时长（exit-faster-than-enter：200ms ≈ 进入 300ms 的 ~67%） */
const EXIT_MS = 200;

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  /** 展开高度：详情用 tall（顶部露出搜索栏/地图），沉浸式内容用 full，表单用 auto */
  size?: 'full' | 'tall' | 'auto';
  children: React.ReactNode;
}

/**
 * 移动端底部弹层：transform/opacity 动画，仅在挂载后切换状态，避免 hydration 不一致
 * - 注册到全局历史层栈，支持浏览器返回键 / Capacitor 硬返回 / 全屏右滑手势逐层关闭
 * - 顶部抓手下拉关闭（移动端触控）
 */
export function BottomSheet({ open, onClose, title, size = 'full', children }: BottomSheetProps) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  /** 下拉关闭手势位移 px */
  const [dragY, setDragY] = useState(0);
  const dragRef = useRef<{ startY: number; active: boolean } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    if (open) {
      // 下一帧切到 visible，保证进入过渡生效
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    // 关闭：等退场过渡完成后再卸载（此前 RAF 会在下一帧即置 false，导致退场动画被截断）
    const t = window.setTimeout(() => setVisible(false), EXIT_MS);
    return () => window.clearTimeout(t);
  }, [mounted, open]);

  // 注册到历史层栈（硬件返回 / 浏览器返回 / 系统侧滑）
  useHistoryLayer(open, onClose);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!mounted || (!open && !visible)) return null;

  const transitioning = open !== visible;
  const exiting = !open && visible;

  const onHandleTouchStart = (e: React.TouchEvent): void => {
    dragRef.current = { startY: e.touches[0].clientY, active: true };
  };
  const onHandleTouchMove = (e: React.TouchEvent): void => {
    const d = dragRef.current;
    if (!d?.active) return;
    const dy = Math.max(0, e.touches[0].clientY - d.startY);
    setDragY(dy);
  };
  const onHandleTouchEnd = (): void => {
    const dy = dragY;
    dragRef.current = null;
    setDragY(0);
    if (dy > 90) onClose();
  };

  return (
    <div className="fixed inset-0 z-[2000]" role="dialog" aria-modal="true" aria-label={title}>
      {/* 遮罩 */}
      <div
        className={cn(
          'absolute inset-0 bg-ink/40 backdrop-blur-[2px] transition-opacity',
          exiting ? 'duration-200' : 'duration-300',
          visible && !transitioning ? 'opacity-100' : 'opacity-0',
        )}
        onClick={onClose}
      />
      {/* 面板（底部预留底部导航高度：抽屉打开时导航常驻最上层可见，内容不被遮挡） */}
      <div
        className={cn(
          'absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[480px] flex-col rounded-t-[28px] bg-cream shadow-[0_-12px_40px_rgba(15,46,34,0.18)]',
          'pb-[calc(env(safe-area-inset-bottom)+58px)] md:pb-[env(safe-area-inset-bottom)]',
          dragY === 0 && cn(
            'transition-transform ease-[cubic-bezier(0.32,0.72,0,1)]',
            exiting ? 'duration-200' : 'duration-300',
          ),
          size === 'full' ? 'h-[92vh]' : size === 'tall' ? 'h-[76vh]' : 'max-h-[88vh]',
        )}
        style={{
          transform:
            dragY > 0
              ? `translateY(${dragY}px)`
              : visible && !transitioning
                ? 'translateY(0)'
                : 'translateY(100%)',
        }}
      >
        <div
          className="flex shrink-0 touch-none items-center justify-between px-5 pt-3 pb-1"
          onTouchStart={onHandleTouchStart}
          onTouchMove={onHandleTouchMove}
          onTouchEnd={onHandleTouchEnd}
        >
          <div className="absolute left-1/2 top-2.5 -translate-x-1/2">
            <div className="sheet-handle" />
          </div>
          {title ? <h2 className="mt-2 text-base font-bold text-ink">{title}</h2> : <span className="mt-2" />}
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="pressable tap-highlight-none mt-2 flex h-8 w-8 items-center justify-center rounded-full bg-white text-ink-soft shadow-sm transition active:scale-90"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-clip overscroll-contain px-5 pb-6">{children}</div>
      </div>
    </div>
  );
}
