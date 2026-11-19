'use client';

/**
 * 消息 Tab：「群聊」+「通知」双页签
 * - 群聊：有旅行群聊的行程汇总（按最近消息时间排序，未读角标）
 * - 通知：站内通知（加入/评价/解散/评论），未读角标，点击跳转目标
 */
import { useCallback, useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { fetchMyTrips } from '@/lib/api';
import { Pressable } from '@/components/common/pressable';
import { PullToRefresh } from '@/components/common/pull-to-refresh';
import { ErrorState, ListSkeleton } from '@/components/common/states';
import { NotificationsPanel } from '@/components/notify/notifications-panel';
import { UserAvatar } from '@/components/user/user-avatar';
import { refreshUnread, useUnreadTrips } from '@/hooks/unread-store';
import { formatDateCN } from '@/lib/geo';
import { cn } from '@/lib/utils';
import type { CurrentUser, MyTripItem } from '@/lib/types';

interface Props {
  user: CurrentUser | null;
  refreshKey: number;
  onOpenChat: (trip: MyTripItem) => void;
  onRequireLogin: () => void;
  onOpenPoi: (poiId: number, tripId?: number) => void;
  onOpenGuide: (guideId: number) => void;
}

export function MessagesPanel({ user, refreshKey, onOpenChat, onRequireLogin, onOpenPoi, onOpenGuide }: Props) {
  const [tab, setTab] = useState<'chats' | 'notify'>('chats');
  const [items, setItems] = useState<MyTripItem[] | null>(null);
  const [error, setError] = useState(false);
  const unread = useUnreadTrips(Boolean(user));

  const load = useCallback(() => {
    if (!user) return;
    setError(false);
    fetchMyTrips()
      .then((res) => setItems(res.trips))
      .catch(() => setError(true));
  }, [user]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  if (!user) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
        <MessageCircle className="h-12 w-12 text-ink/25" />
        <p className="text-sm font-semibold text-ink">登录后查看群聊与通知</p>
        <p className="text-xs text-ink/45">参加旅行后可进入群聊，还能收到加入、评价等通知</p>
        <Pressable
          onClick={onRequireLogin}
          className="mt-2 rounded-full bg-mint px-6 py-2.5 text-sm font-semibold text-ink shadow-mint"
        >
          去登录
        </Pressable>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <header className="safe-top shrink-0 px-5 pb-2 pt-3">
        <h1 className="text-xl font-bold text-ink">消息</h1>
      </header>

      {/* 子页签：群聊 / 通知（未读各自统计） */}
      <div className="flex shrink-0 gap-2 px-5 pb-2">
        {(
          [
            { key: 'chats', label: '群聊', unread: unread.total },
            { key: 'notify', label: '通知', unread: unread.notifyUnread },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'relative rounded-full px-4 py-1.5 text-[13px] font-semibold transition',
              tab === t.key ? 'bg-mint text-ink shadow-mint' : 'bg-black/[0.05] text-ink/55',
            )}
          >
            {t.label}
            {t.unread > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
                {t.unread > 99 ? '99+' : t.unread}
              </span>
            )}
          </Pressable>
        ))}
      </div>

      {tab === 'notify' ? (
        <NotificationsPanel
          onUnreadChange={() => void refreshUnread()}
          onNavigate={(link) => {
            // 解析通知跳转目标：?poi=<id>&trip=<id> 或 ?guide=<id>
            const params = new URLSearchParams(link.startsWith('?') ? link.slice(1) : link);
            const guideId = Number(params.get('guide') ?? 0);
            const poiId = Number(params.get('poi') ?? 0);
            const tripId = Number(params.get('trip') ?? 0);
            if (guideId > 0) onOpenGuide(guideId);
            else if (poiId > 0) onOpenPoi(poiId, tripId > 0 ? tripId : undefined);
          }}
        />
      ) : error ? (
        <ErrorState title="消息加载失败" onRetry={load} />
      ) : items === null ? (
        <ListSkeleton rows={4} />
      ) : items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
          <MessageCircle className="h-12 w-12 text-ink/20" />
          <p className="text-sm font-semibold text-ink/60">还没有群聊</p>
          <p className="text-xs text-ink/40">发起或参加旅行后，即可进入旅行群聊</p>
        </div>
      ) : (
        <PullToRefresh onRefresh={load} className="flex-1">
          <ul className="space-y-2.5 px-5 pb-6 pt-2">
            {items.map((t) => (
              <li key={t.trip_id}>
                <Pressable
                  onClick={() => onOpenChat(t)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-black/[0.05] bg-white p-3.5 text-left shadow-card"
                >
                  <UserAvatar name={t.creator_name ?? '旅'} url={null} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[15px] font-semibold text-ink">
                        {t.poi_name}
                        <span className="text-ink/40"> · 旅行群聊</span>
                      </p>
                      <span className="shrink-0 text-[11px] text-ink/40">{formatDateCN(t.depart_date)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink/50">
                      {t.is_creator ? '你发起的' : `${t.creator_name ?? 'TA'} 发起的`} · {t.participant_count}/{t.max_people} 人同行
                    </p>
                  </div>
                  {(t.unread_count ?? 0) > 0 && (
                    <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">
                      {t.unread_count! > 99 ? '99+' : t.unread_count}
                    </span>
                  )}
                </Pressable>
              </li>
            ))}
          </ul>
        </PullToRefresh>
      )}
    </div>
  );
}
