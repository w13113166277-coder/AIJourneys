'use client';

import { Backpack, Compass, Map as MapIcon, MessagesSquare, NotebookPen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { hapticLight } from '@/components/common/states';

export type TabKey = 'home' | 'guides' | 'trips' | 'messages' | 'me';

const TABS: { key: TabKey; label: string; icon: typeof MapIcon }[] = [
  { key: 'home', label: '首页', icon: MapIcon },
  { key: 'guides', label: '攻略', icon: Compass },
  { key: 'trips', label: '行程', icon: NotebookPen },
  { key: 'messages', label: '消息', icon: MessagesSquare },
  { key: 'me', label: '我的', icon: Backpack },
];

export function BottomNav(props: {
  active: TabKey;
  unreadTotal: number;
  unreadTripCount: number;
  onChange: (tab: TabKey) => void;
  /**
   * 全屏覆盖层（群聊/攻略阅读/地图总览）打开时下滑隐藏避让。
   * 导航始终常驻挂载（不卸载），隐藏/出现均为 200ms 平滑过渡，避免切换时闪烁跳动。
   */
  hidden?: boolean;
}) {
  return (
    <nav
      className={cn(
        'bottom-nav-glass pointer-events-auto absolute inset-x-0 bottom-0 z-[2100] border-t border-ink/[0.06] bg-cream/92 transition-[transform,opacity] duration-200 ease-out md:hidden',
        props.hidden && 'pointer-events-none translate-y-[105%] opacity-0',
      )}
      aria-label="底部导航"
      aria-hidden={props.hidden || undefined}
    >
      <div className="safe-bottom mx-auto grid max-w-[480px] grid-cols-5">
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = props.active === key;
          const badge = key === 'messages' ? props.unreadTotal : key === 'trips' ? props.unreadTripCount : 0;
          return (
            <button
              key={key}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                if (!active) void hapticLight();
                props.onChange(key);
              }}
              className={cn(
                'tap-highlight-none relative flex h-[52px] flex-col items-center justify-center gap-0.5 pt-1.5 transition active:scale-95',
                active ? 'text-mint-deep' : 'text-ink-soft/70',
              )}
            >
              <span className="relative">
                <Icon
                  className={cn('h-[22px] w-[22px] transition-transform', active && 'scale-110')}
                  strokeWidth={active ? 2.4 : 1.9}
                  fill={active ? 'rgba(16,185,129,0.12)' : 'none'}
                />
                {badge > 0 ? (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[10px] font-bold leading-none text-white shadow-sm">
                    {badge > 99 ? '99+' : badge}
                  </span>
                ) : null}
              </span>
              <span className={cn('text-[10.5px] leading-none', active ? 'font-bold' : 'font-medium')}>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
