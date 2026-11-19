'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/**
 * 移动端按压反馈按钮：按下 scale 0.97 + 轻微透明度变化（统一点击手感）。
 * 原生 App 内附带轻震动（由调用方决定是否 haptic，这里不默认触发，避免过度震动）。
 */
export const Pressable = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function Pressable({ className, ...props }, ref) {
    return (
      <button
        ref={ref}
        className={cn(
          'tap-highlight-none transition-transform duration-100 ease-out active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
          className,
        )}
        {...props}
      />
    );
  },
);
