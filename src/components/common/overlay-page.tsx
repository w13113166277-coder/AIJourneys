'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/** 退场时长（exit-faster-than-enter：160ms ≈ overlay-enter 进场 240ms 的 ~67%） */
const OVERLAY_EXIT_MS = 160;

/**
 * 全屏覆盖层容器：统一 enter（overlay-enter 240ms）与 exit（overlay-leave 160ms）时长。
 * 打开下一帧切 visible 触发进场过渡；关闭延迟 OVERLAY_EXIT_MS 后再卸载，让退场动画完整播放。
 * 与 BottomSheet 一致：仅在挂载后切换状态，避免 hydration 不一致。
 */
export function OverlayPage(props: {
  open: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    if (props.open) {
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    const t = window.setTimeout(() => setVisible(false), OVERLAY_EXIT_MS);
    return () => window.clearTimeout(t);
  }, [mounted, props.open]);

  if (!mounted || (!props.open && !visible)) return null;

  return (
    <div className={cn(props.open ? 'overlay-enter' : 'overlay-leave', props.className)}>
      {props.children}
    </div>
  );
}
