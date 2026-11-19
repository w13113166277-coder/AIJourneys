'use client';

import { useEffect, useRef } from 'react';

const EDGE_PX = 24; // 仅响应屏幕左/右边缘起手
const TRIGGER_X = 80; // 横向位移超过该距离触发返回
const MAX_START_Y_OFFSET = 120; // 纵向偏移过大视为竖向滚动，放弃

interface SwipeState {
  x: number;
  y: number;
  active: boolean;
  from: 'left' | 'right';
}

/**
 * 边缘滑动返回：从屏幕左边缘 24px 内右滑、或右边缘 24px 内左滑超过 80px，即 history.back()。
 * - 仅在历史栈中存在「覆盖层」时生效（由 useHistoryLayer 计数），避免与地图拖拽 / 列表横滚冲突；
 * - iOS WKWebView 原生左缘手势优先，本组件作为双端（含 Android / 鸿蒙 WebView）与右缘的兜底。
 */
export function EdgeSwipeBack() {
  const startRef = useRef<SwipeState | null>(null);
  const hintLeftRef = useRef<HTMLDivElement | null>(null);
  const hintRightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const w = window;
    const layerCount = (): number =>
      (w as unknown as { __historyLayerCount?: number }).__historyLayerCount ?? 0;

    const resetHint = (el: HTMLDivElement | null): void => {
      if (!el) return;
      el.style.opacity = '0';
      el.style.transform = 'translateX(0)';
    };

    const onStart = (e: TouchEvent): void => {
      if (layerCount() <= 0) return;
      const t = e.touches[0];
      if (!t) return;
      const fromLeft = t.clientX <= EDGE_PX;
      const fromRight = t.clientX >= w.innerWidth - EDGE_PX;
      if (!fromLeft && !fromRight) return;
      startRef.current = { x: t.clientX, y: t.clientY, active: true, from: fromLeft ? 'left' : 'right' };
    };

    const onMove = (e: TouchEvent): void => {
      const s = startRef.current;
      if (!s?.active) return;
      const t = e.touches[0];
      if (!t) return;
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Math.abs(dy) > MAX_START_Y_OFFSET && Math.abs(dy) > Math.abs(dx)) {
        s.active = false;
        return;
      }
      // 左缘右滑为正、右缘左滑为正（统一「向返回方向」的进度）
      const progress = s.from === 'left' ? Math.max(0, dx) : Math.max(0, -dx);
      const hint = s.from === 'left' ? hintLeftRef.current : hintRightRef.current;
      if (hint && progress > 0) {
        hint.style.opacity = String(Math.min(0.55, (progress / TRIGGER_X) * 0.55));
        const shift = Math.min(46, progress / 2);
        hint.style.transform = `translateX(${s.from === 'left' ? shift : -shift}px)`;
      }
    };

    const onEnd = (e: TouchEvent): void => {
      const s = startRef.current;
      startRef.current = null;
      resetHint(hintLeftRef.current);
      resetHint(hintRightRef.current);
      if (!s?.active) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      const progress = s.from === 'left' ? dx : -dx;
      if (progress > TRIGGER_X && Math.abs(dx) > Math.abs(dy) * 1.4 && layerCount() > 0) {
        w.history.back();
      }
    };

    w.addEventListener('touchstart', onStart, { passive: true });
    w.addEventListener('touchmove', onMove, { passive: true });
    w.addEventListener('touchend', onEnd, { passive: true });
    w.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      w.removeEventListener('touchstart', onStart);
      w.removeEventListener('touchmove', onMove);
      w.removeEventListener('touchend', onEnd);
      w.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  return (
    <>
      <div
        ref={hintLeftRef}
        aria-hidden
        className="pointer-events-none fixed left-0 top-1/2 z-[120] flex h-16 w-16 -translate-y-1/2 items-center justify-center rounded-r-full opacity-0"
      >
        <span className="text-2xl text-mint-deep">‹</span>
      </div>
      <div
        ref={hintRightRef}
        aria-hidden
        className="pointer-events-none fixed right-0 top-1/2 z-[120] flex h-16 w-16 -translate-y-1/2 items-center justify-center rounded-l-full opacity-0"
      >
        <span className="text-2xl text-mint-deep">›</span>
      </div>
    </>
  );
}
