'use client';

import { ChevronLeft } from 'lucide-react';
import { ChatRoom } from './chat-room';
import type { ChatCardPayload } from '@/lib/chat-cards';

/**
 * 页面级全屏群聊（从底部导航的消息/行程 Tab 进入，非抽屉）。
 * 进入即由 ChatRoom 自动标记已读；返回上一层由左上角/右滑/系统返回触发。
 */
export function ChatView(props: {
  tripId: number;
  currentUserId: number | null;
  title: string;
  onBack: () => void;
  /** 退出/解散旅行后回调（关闭群聊并刷新行程与未读） */
  onLeftTrip?: () => void;
  /** 点击图文分享卡片：打开旅行/攻略详情 */
  onOpenCard?: (card: ChatCardPayload) => void;
}) {
  return (
    <div
      data-native-vv
      className="absolute inset-x-0 z-[600] flex flex-col bg-cream"
      style={{ top: 'var(--vvt, 0px)', height: 'var(--vvh, 100dvh)' }}
    >
      <div className="safe-top flex shrink-0 items-center gap-1 border-b border-ink/[0.06] bg-white/90 px-2 pb-2 pt-2 backdrop-blur">
        <button
          type="button"
          onClick={props.onBack}
          className="tap-highlight-none flex h-10 w-10 items-center justify-center rounded-full text-ink-soft transition active:scale-90"
          aria-label="返回"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
        <p className="min-w-0 flex-1 truncate pr-3 text-[15px] font-bold text-ink">{props.title} · 旅行群聊</p>
      </div>
      <div className="min-h-0 flex-1">
        <ChatRoom
          tripId={props.tripId}
          currentUserId={props.currentUserId}
          title={props.title}
          onLeftTrip={props.onLeftTrip}
          onOpenCard={props.onOpenCard}
        />
      </div>
    </div>
  );
}
