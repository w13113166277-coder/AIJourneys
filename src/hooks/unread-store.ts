/**
 * 群聊未读消息共享轮询（模块级单例）
 *
 * 底部导航角标、消息 Tab、行程 Tab 共用同一份轮询结果，
 * 无论多少个组件订阅，登录状态下全局只有一个 30s 轮询请求。
 */
import { useEffect, useState } from 'react';
import { fetchMyTrips, fetchNotificationUnreadCount } from '@/lib/api';
import type { MyTripItem } from '@/lib/types';
import { initChatNotifications, notifyNewMessages, setBadgeCount } from '@/lib/chat-notifications';

const POLL_INTERVAL_MS = 30_000;

interface UnreadState {
  /** 群聊未读总数（所有行程求和，99+ 由展示层处理） */
  total: number;
  /** 有未读的行程列表（按未读数降序） */
  trips: MyTripItem[];
  /** 站内通知未读数（与群聊未读并行统计） */
  notifyUnread: number;
  loading: boolean;
  error: string | null;
  /** 最近一次成功刷新时间 */
  updatedAt: number;
}

function freshState(): UnreadState {
  return { total: 0, trips: [], notifyUnread: 0, loading: false, error: null, updatedAt: 0 };
}

let state: UnreadState = freshState();
let timer: ReturnType<typeof setInterval> | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
/** 登录态订阅者（唯一 token）；集合非空 = 至少一个订阅者已登录 */
const loggedInSubscribers = new Set<number>();
let subscriberSeq = 0;
let anyLoggedIn = false;

/** 上一轮每个行程的未读数（用于检测「新消息」增量） */
let lastUnread = new Map<number, number>();
/** 是否已建立基线（首轮拉取只建基线不弹通知，避免登录即刷历史未读） */
let baselineReady = false;
/** 当前正在查看的群聊行程（此群的新消息不弹系统通知，界面上已实时可见） */
let activeChatTripId: number | null = null;

function emit(): void {
  for (const fn of listeners) fn();
}

function setState(patch: Partial<UnreadState>): void {
  state = { ...state, ...patch };
  emit();
}

/** 拉取我的行程并汇总未读（并发去重） */
export function refreshUnread(): Promise<void> {
  if (inflight) return inflight;
  setState({ loading: true, error: null });
  inflight = (async () => {
    try {
      const [tripsRes, notifyRes] = await Promise.all([
        fetchMyTrips(),
        fetchNotificationUnreadCount().catch(() => ({ count: 0 })),
      ]);
      const withUnread = tripsRes.trips
        .filter((t) => (t.unread_count ?? 0) > 0)
        .sort((a, b) => (b.unread_count ?? 0) - (a.unread_count ?? 0));
      const total = withUnread.reduce((sum, t) => sum + (t.unread_count ?? 0), 0);
      setState({
        trips: withUnread,
        total,
        notifyUnread: notifyRes.count,
        loading: false,
        error: null,
        updatedAt: Date.now(),
      });
      syncNotifications(withUnread, total + notifyRes.count);
    } catch (err) {
      // 401 等静默，不打断界面
      setState({ loading: false, error: err instanceof Error ? err.message : '未读刷新失败' });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** 检测新消息增量 → 弹系统通知 + 更新桌面角标（仅原生 App） */
function syncNotifications(withUnread: MyTripItem[], badgeTotal: number): void {
  // 首次进入 App 时建立基线，不弹历史未读（避免登录即刷屏）
  if (!baselineReady) {
    baselineReady = true;
    for (const t of withUnread) lastUnread.set(t.trip_id, t.unread_count ?? 0);
    void initChatNotifications();
    void setBadgeCount(badgeTotal);
    return;
  }

  const notices: Array<{ title: string; body: string }> = [];
  const currentIds = new Set<number>();
  for (const t of withUnread) {
    currentIds.add(t.trip_id);
    const prev = lastUnread.get(t.trip_id) ?? 0;
    const cur = t.unread_count ?? 0;
    if (cur > prev && t.trip_id !== activeChatTripId) {
      const lm = t.last_message;
      const body = lm ? `${lm.sender_name}：${lm.content}` : `${cur} 条新消息`;
      notices.push({
        title: `「${t.poi_name}」旅行群聊`,
        body: body.length > 60 ? `${body.slice(0, 60)}…` : body,
      });
    }
    lastUnread.set(t.trip_id, cur);
  }
  // 清理已读（unread=0 已不在 withUnread）的陈旧基线，避免下次漏报
  for (const id of [...lastUnread.keys()]) {
    if (!currentIds.has(id)) lastUnread.delete(id);
  }

  if (notices.length > 0) void notifyNewMessages(notices);
  void setBadgeCount(badgeTotal);
}

/** 标记当前正在查看的群聊（此群新消息不弹系统通知，界面实时可见） */
export function setActiveChatTripId(tripId: number | null): void {
  activeChatTripId = tripId;
}

function recompute(): void {
  anyLoggedIn = loggedInSubscribers.size > 0;
  if (anyLoggedIn) {
    if (!timer) {
      void refreshUnread();
      timer = setInterval(() => {
        void refreshUnread();
      }, POLL_INTERVAL_MS);
    }
  } else {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    state = freshState();
    lastUnread = new Map();
    baselineReady = false;
    activeChatTripId = null;
    void setBadgeCount(0);
    emit();
  }
}

/** 订阅未读状态；isLoggedIn=false（未登录）时不轮询并返回空态 */
export function useUnreadTrips(isLoggedIn: boolean): UnreadState {
  const [, force] = useState(0);

  useEffect(() => {
    const token = ++subscriberSeq;
    const fn = (): void => force((n) => n + 1);
    listeners.add(fn);
    if (isLoggedIn) loggedInSubscribers.add(token);
    recompute();

    return () => {
      listeners.delete(fn);
      loggedInSubscribers.delete(token);
      recompute();
    };
  }, [isLoggedIn]);

  return state;
}

/** 未读数本地乐观归零（进入群聊/标已读后立即更新角标，无需等下一轮轮询） */
export function clearTripUnreadLocally(tripId: number): void {
  const trips = state.trips.filter((t) => t.trip_id !== tripId);
  setState({ trips, total: trips.reduce((sum, t) => sum + (t.unread_count ?? 0), 0) });
  // 重置该行程基线：已读后新消息应重新触发系统通知
  lastUnread.delete(tripId);
}

/** 通知未读数本地乐观归零（进入通知 Tab/全部已读后立即更新角标） */
export function clearNotifyUnreadLocally(): void {
  setState({ notifyUnread: 0 });
}
