'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  deleteNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
  type NotificationType,
} from '@/lib/api';
import { Pressable } from '@/components/common/pressable';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/states';
import { cn } from '@/lib/utils';

const TYPE_META: Record<NotificationType, { emoji: string; label: string }> = {
  trip_join: { emoji: '🙋', label: '加入旅行' },
  trip_dissolved: { emoji: '📢', label: '行程变更' },
  guide_review: { emoji: '⭐', label: '攻略评价' },
  guide_comment: { emoji: '💬', label: '攻略评论' },
  trip_reminder: { emoji: '⏰', label: '出发提醒' },
  admin: { emoji: '📢', label: '系统通知' },
};

/** 相对时间：刚刚 / n分钟前 / n小时前 / 昨天 / MM-dd */
function formatRelative(iso: string): string {
  const t = new Date(iso).getTime();
  const diff = Date.now() - t;
  if (diff < 60_000) return '刚刚';
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小时前`;
  const d = new Date(t);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (t >= startOfToday - 86400_000) return '昨天';
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const PAGE_SIZE = 20;

/** 站内通知列表（消息 Tab「通知」子页签） */
export function NotificationsPanel(props: {
  onUnreadChange: () => void;
  /** 点击通知跳转（link 形如 ?poi=1&trip=2 或 ?guide=3） */
  onNavigate: (link: string) => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (p: number, replace: boolean) => {
    if (replace) setLoading(true);
    else setLoadingMore(true);
    setError(false);
    try {
      const res = await fetchNotifications(p, PAGE_SIZE);
      setItems((prev) => (replace ? res.items : [...prev, ...res.items]));
      setTotal(res.total);
      setPage(res.page);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    void load(1, true);
  }, [load]);

  const openItem = async (n: NotificationItem): Promise<void> => {
    if (!n.read_at) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
      void markNotificationRead(n.id)
        .then(() => props.onUnreadChange())
        .catch(() => undefined);
    }
    if (n.link) props.onNavigate(n.link);
  };

  const removeItem = async (n: NotificationItem): Promise<void> => {
    const snapshot = items;
    setItems((prev) => prev.filter((x) => x.id !== n.id));
    setTotal((t) => Math.max(0, t - 1));
    try {
      await deleteNotification(n.id);
      props.onUnreadChange();
    } catch (err) {
      setItems(snapshot);
      toast.error(err instanceof Error ? err.message : '删除失败');
    }
  };

  const readAll = async (): Promise<void> => {
    setItems((prev) => prev.map((x) => ({ ...x, read_at: x.read_at ?? new Date().toISOString() })));
    try {
      await markAllNotificationsRead();
      props.onUnreadChange();
      toast.success('已全部标为已读');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '操作失败');
    }
  };

  const hasMore = items.length < total;
  const hasUnread = items.some((x) => !x.read_at);

  const onScroll = (e: React.UIEvent<HTMLDivElement>): void => {
    if (loading || loadingMore || !hasMore) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) void load(page + 1, false);
  };

  return (
    <div className="flex h-full flex-col">
      {hasUnread && (
        <div className="flex shrink-0 justify-end px-4 pb-1 pt-1">
          <Pressable
            onClick={() => void readAll()}
            className="inline-flex items-center gap-1 rounded-full bg-mint/10 px-3 py-1.5 text-[11px] font-bold text-mint-deep"
          >
            <CheckCheck className="h-3.5 w-3.5" /> 全部已读
          </Pressable>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-28 pt-1" onScroll={onScroll}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : error ? (
          <ErrorState onRetry={() => void load(1, true)} />
        ) : items.length === 0 ? (
          <EmptyState icon="🔔" title="暂无通知" desc="有人加入你的旅行或互动你的攻略时会提醒你" />
        ) : (
          <div className="space-y-2.5">
            {items.map((n) => {
              const meta = TYPE_META[n.type] ?? { emoji: '🔔', label: '通知' };
              return (
                <div
                  key={n.id}
                  className={cn(
                    'relative flex items-start gap-3 rounded-2xl border border-ink/5 p-3 shadow-sm shadow-ink/[0.04]',
                    n.read_at ? 'bg-white/70' : 'bg-white',
                  )}
                >
                  <Pressable onClick={() => void openItem(n)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cream text-lg">
                      {meta.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className={cn('truncate text-[13px]', n.read_at ? 'font-semibold text-ink/80' : 'font-bold text-ink')}>
                          {n.title}
                        </span>
                        {!n.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-coral" />}
                      </span>
                      {n.body && <span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-ink-soft">{n.body}</span>}
                      <span className="mt-1 block text-[10px] text-ink-soft/60">{formatRelative(n.created_at)}</span>
                    </span>
                  </Pressable>
                  <button
                    type="button"
                    aria-label="删除通知"
                    onClick={() => void removeItem(n)}
                    className="tap-highlight-none shrink-0 rounded-full p-1.5 text-ink-soft/50 transition hover:bg-ink/5 active:scale-90"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
            {loadingMore && <ListSkeleton rows={2} />}
            {!hasMore && items.length > 0 && <p className="py-4 text-center text-xs text-ink-soft/70">— 已经到底啦 —</p>}
          </div>
        )}
        {items.length === 0 && !loading && !error && (
          <div className="py-6 text-center">
            <Bell className="mx-auto h-5 w-5 text-ink-soft/30" />
          </div>
        )}
      </div>
    </div>
  );
}
