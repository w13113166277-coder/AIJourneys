'use client';

import { useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { cn } from '@/lib/utils';

const MAX_PULL = 64;
const TRIGGER = 52;

/**
 * 下拉刷新容器（移动端原生手感）
 * - 仅在内容滚动到顶部时才触发，避免与列表内部滚动冲突；
 * - 阈值松手触发 onRefresh，显示品牌色旋转指示器；
 * - 不拦截水平方向手势（地图/横滑不冲突）；
 * - 拖拽中即时跟随手指，松手/刷新完成后 300ms ease-out 平滑回弹。
 */
export function PullToRefresh(props: {
  onRefresh: () => Promise<void> | void;
  children: ReactNode;
  className?: string;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
}) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  /** 拖拽中不加过渡（即时跟手）；松手后回弹才加过渡 */
  const [dragging, setDragging] = useState(false);
  const startY = useRef(0);
  const startX = useRef(0);
  const tracking = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const onTouchStart = (e: TouchEvent<HTMLDivElement>): void => {
    if (refreshing) return;
    const el = scrollRef.current;
    if (el && el.scrollTop > 0) return;
    startY.current = e.touches[0].clientY;
    startX.current = e.touches[0].clientX;
    tracking.current = true;
    setDragging(true);
  };

  const onTouchMove = (e: TouchEvent<HTMLDivElement>): void => {
    if (!tracking.current || refreshing) return;
    const dy = e.touches[0].clientY - startY.current;
    const dx = e.touches[0].clientX - startX.current;
    // 横向位移更大 → 交给横向滚动/地图
    if (Math.abs(dx) > Math.abs(dy)) {
      tracking.current = false;
      return;
    }
    if (dy <= 0) {
      if (pull !== 0) setPull(0);
      return;
    }
    // 阻尼衰减
    const eased = Math.min(MAX_PULL, dy * 0.45);
    setPull(eased);
  };

  const onTouchEnd = async (): Promise<void> => {
    if (!tracking.current) return;
    tracking.current = false;
    setDragging(false);
    if (pull >= TRIGGER) {
      setRefreshing(true);
      setPull(44);
      try {
        await props.onRefresh();
      } finally {
        setRefreshing(false);
        setPull(0);
      }
    } else {
      setPull(0);
    }
  };

  return (
    <div
      className={cn('relative h-full overflow-y-auto overscroll-y-none', props.className)}
      ref={scrollRef}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={() => void onTouchEnd()}
      onTouchCancel={() => {
        tracking.current = false;
        setDragging(false);
        setPull(0);
      }}
      onScroll={props.onScroll}
    >
      <div
        className={cn(
          'pointer-events-none absolute left-0 right-0 top-0 z-10 flex items-start justify-center transition-all duration-300 ease-out',
          dragging && 'transition-none',
          pull > 0 || refreshing ? 'opacity-100' : 'opacity-0',
        )}
        style={{ transform: `translateY(${pull - 28}px)` }}
      >
        <span
          className={cn(
            'mt-1 flex h-7 w-7 items-center justify-center rounded-full bg-white text-mint shadow-md transition-transform',
            refreshing && 'animate-spin',
          )}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <path d="M21 3v6h-6" />
          </svg>
        </span>
      </div>
      {props.children}
    </div>
  );
}
