'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Check, Clock, Copy, Crown, ExternalLink, Loader2, MapPin, MoreHorizontal, ReceiptText, RotateCcw, SendHorizonal, Smile, Sparkles, Trash2, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/user/user-avatar';
import { TripTools } from '@/components/trip/trip-tools';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { parseChatCard, type ChatCardPayload } from '@/lib/chat-cards';
import { copyText } from '@/lib/share';
import { setActiveChatTripId } from '@/hooks/unread-store';
import {
  askTripAi,
  deleteChatMessage,
  fetchChatMessages,
  leaveTrip,
  markChatRead,
  sendChatMessage,
  summarizeTripChat,
  ApiError,
  type ChatFetchResponse,
} from '@/lib/api';
import { formatChatClock, formatChatDay, formatDateTimeCN } from '@/lib/geo';
import { chinaTodayStr } from '@/lib/date';
import { cn } from '@/lib/utils';
import type { ChatMember, ChatMessageItem } from '@/lib/types';

interface ChatRoomProps {
  tripId: number;
  currentUserId: number | null;
  /** 标题（游玩点名称），用于头部展示 */
  title?: string;
  /** 退出/解散旅行成功后的回调（关闭群聊并刷新列表） */
  onLeftTrip?: () => void;
  /** 点击图文分享卡片（旅行/攻略）时打开对应详情；未传则卡片不可点击跳转 */
  onOpenCard?: (card: ChatCardPayload) => void;
}

type LocalMessage = ChatMessageItem & { pending?: boolean; failed?: boolean };

const POLL_MS = 5000;
const PAGE_SIZE = 30;
const QUICK_EMOJIS = ['😀', '😂', '👍', '🙌', '⛺', '🌄', '🍜', '📷', '🚗', '✨', '🎉', '❤️'];

/** 将消息中的 URL 渲染为可点击链接 */
function renderContent(content: string, mine: boolean): React.ReactNode {
  const re = /(https?:\/\/[^\s<>"'）)】]+)/g;
  const parts = content.split(re);
  if (parts.length === 1) return content;
  const linkRe = /^https?:\/\//;
  return parts.map((part, i) => {
    if (linkRe.test(part)) {
      return (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className={cn('break-all underline underline-offset-2', mine ? 'text-white/95' : 'text-mint-deep')}
        >
          {part}
        </a>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

/**
 * 旅行群聊房间：按天时间线 / 成员列表（发起人标识）/ 乐观发送 + 失败重试 /
 * 消息删除（本人/发起人）/ 退群入口 / 轮询拉新 / 自动已读。
 * 纯内容组件，可嵌入任意 sheet 视图；输入条贴底，键盘弹出时由外层 dvh 布局自适应。
 */
export function ChatRoom({ tripId, currentUserId, title, onLeftTrip, onOpenCard }: ChatRoomProps) {
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [tripInfo, setTripInfo] = useState<ChatFetchResponse['trip'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [membersOpen, setMembersOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [actionMsgId, setActionMsgId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  /** 旅行工具箱弹层（AA 账单 / 物品清单 / 预算） */
  const [billOpen, setBillOpen] = useState(false);
  /** AI 助手提问模式（输入条切换，提问与回复均入群聊时间线） */
  const [aiMode, setAiMode] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);
  const [summarizing, setSummarizing] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const tempSeq = useRef(0);
  const aliveRef = useRef(true);

  const scrollToBottom = useCallback((smooth = false): void => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  const isCreator = tripInfo != null && currentUserId != null && tripInfo.creator_id === currentUserId;
  const tripEnded = tripInfo != null && tripInfo.depart_date < chinaTodayStr();

  // 标记当前查看的群聊（新消息不弹系统通知，界面实时可见）
  useEffect(() => {
    setActiveChatTripId(tripId);
    return () => setActiveChatTripId(null);
  }, [tripId]);

  // 初始加载 + 标记已读
  useEffect(() => {
    aliveRef.current = true;
    setLoading(true);
    fetchChatMessages(tripId, { limit: PAGE_SIZE })
      .then((res) => {
        if (!aliveRef.current) return;
        setMessages(res.messages);
        setMembers(res.members);
        setTripInfo(res.trip);
        setHasMore(res.messages.length >= PAGE_SIZE);
        void markChatRead(tripId).catch(() => undefined);
        setTimeout(() => scrollToBottom(), 50);
      })
      .catch((err) => {
        if (!aliveRef.current) return;
        toast.error(err instanceof ApiError && err.code === 'NOT_PARTICIPANT' ? '仅旅行参与者可进入群聊' : '群聊加载失败');
      })
      .finally(() => {
        if (aliveRef.current) setLoading(false);
      });
    return () => {
      aliveRef.current = false;
    };
  }, [tripId, scrollToBottom]);

  // 轮询拉新（after_id 增量）
  useEffect(() => {
    const timer = setInterval(() => {
      setMessages((prev) => {
        const lastReal = [...prev].reverse().find((m) => m.id > 0);
        fetchChatMessages(tripId, { afterId: lastReal?.id ?? 0, limit: 50 })
          .then((res) => {
            if (!aliveRef.current || res.messages.length === 0) return;
            const incoming = res.messages;
            setMembers(res.members);
            setMessages((cur) => {
              const exist = new Set(cur.map((m) => m.id));
              const fresh = incoming.filter((m) => !exist.has(m.id));
              if (fresh.length === 0) return cur;
              const el = listRef.current;
              const nearBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 160 : true;
              setTimeout(() => {
                if (nearBottom) scrollToBottom(true);
              }, 30);
              void markChatRead(tripId).catch(() => undefined);
              // 乐观气泡与轮询拉回的真实消息去重（AI 提问耗时较长，轮询可能先带回提问）
              const merged: LocalMessage[] = [...cur, ...fresh];
              return merged.filter(
                (m) => !(m.pending && m.id < 0 && fresh.some((f) => f.user.id === m.user.id && f.content === m.content)),
              );
            });
          })
          .catch(() => undefined);
        return prev;
      });
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [tripId, scrollToBottom]);

  /** 加载更早消息（ref 锁防并发） */
  const loadingMoreRef = useRef(false);
  const messagesRef = useRef<LocalMessage[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  const loadMore = useCallback(async (): Promise<void> => {
    if (loadingMoreRef.current) return;
    const first = messagesRef.current.find((m) => m.id > 0);
    if (!first) return;
    const firstId = first.id;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const el = listRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    try {
      const res = await fetchChatMessages(tripId, { beforeId: firstId, limit: PAGE_SIZE });
      if (!aliveRef.current) return;
      setMessages((now) => [...res.messages, ...now]);
      setHasMore(res.messages.length >= PAGE_SIZE);
      setTimeout(() => {
        if (el) el.scrollTop = el.scrollHeight - prevHeight;
      }, 30);
    } catch {
      toast.error('加载失败，请稍后再试');
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [tripId]);

  /** 发送（乐观更新，失败保留气泡可重试） */
  const doSend = async (content: string, tempId: number): Promise<void> => {
    try {
      const res = await sendChatMessage(tripId, content);
      if (!aliveRef.current) return;
      setMessages((cur) => cur.map((m) => (m.id === tempId ? res.message : m)));
    } catch (err) {
      if (!aliveRef.current) return;
      setMessages((cur) => cur.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true } : m)));
      toast.error(err instanceof ApiError && err.code === 'NOT_PARTICIPANT' ? '你已不在该旅行中，无法发言' : '发送失败，可点击消息重试');
    }
  };

  const send = async (): Promise<void> => {
    const content = input.trim();
    if (!content || sending) return;
    setSending(true);
    setInput('');
    setEmojiOpen(false);
    const tempId = -(++tempSeq.current);
    const optimistic: LocalMessage = {
      id: tempId,
      trip_id: tripId,
      content,
      created_at: new Date().toISOString(),
      user: { id: currentUserId ?? 0, nickname: '我', avatar_url: null },
      pending: true,
    };
    setMessages((cur) => [...cur, optimistic]);
    setTimeout(() => scrollToBottom(true), 30);
    if (aiMode) {
      await sendToAi(content, tempId);
    } else {
      await doSend(content, tempId);
    }
    if (aliveRef.current) {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  /** AI 助手提问：乐观展示提问 → 服务端百炼作答 → 提问与回复入库（轮询去重兜底） */
  const sendToAi = async (content: string, tempId: number): Promise<void> => {
    setAiThinking(true);
    try {
      const res = await askTripAi(tripId, content);
      if (!aliveRef.current) return;
      setMessages((cur) => {
        const exist = new Set(cur.map((m) => m.id));
        const next = cur.map((m) => (m.id === tempId ? res.question : m));
        const additions = [res.question, res.answer].filter((m) => !exist.has(m.id) && !next.some((x) => x.id === m.id));
        return [...next, ...additions];
      });
      void markChatRead(tripId).catch(() => undefined);
      setTimeout(() => scrollToBottom(true), 30);
    } catch (err) {
      if (!aliveRef.current) return;
      setMessages((cur) => cur.filter((m) => m.id !== tempId));
      toast.error(err instanceof Error ? err.message : 'AI 助手暂时无法回答，请稍后再试');
    } finally {
      if (aliveRef.current) setAiThinking(false);
    }
  };

  /** AI 总结群聊（要点/待办/未决问题，以助手消息入群聊时间线） */
  const doSummarize = async (): Promise<void> => {
    if (summarizing) return;
    setSummarizing(true);
    try {
      const res = await summarizeTripChat(tripId);
      if (!aliveRef.current) return;
      setMessages((cur) => (cur.some((m) => m.id === res.message.id) ? cur : [...cur, res.message]));
      void markChatRead(tripId).catch(() => undefined);
      setTimeout(() => scrollToBottom(true), 30);
      toast.success('群聊小结已生成');
    } catch (err) {
      if (aliveRef.current) toast.error(err instanceof Error ? err.message : '总结失败，请稍后再试');
    } finally {
      if (aliveRef.current) setSummarizing(false);
    }
  };

  /** 重发失败消息 */
  const retryMessage = async (m: LocalMessage): Promise<void> => {
    if (!m.failed) return;
    setMessages((cur) => cur.map((x) => (x.id === m.id ? { ...x, failed: false, pending: true } : x)));
    await doSend(m.content, m.id);
  };

  /** 删除消息（本人 / 发起人） */
  const removeMessage = async (m: LocalMessage): Promise<void> => {
    setActionMsgId(null);
    if (m.id < 0) {
      setMessages((cur) => cur.filter((x) => x.id !== m.id));
      return;
    }
    try {
      await deleteChatMessage(tripId, m.id);
      setMessages((cur) => cur.filter((x) => x.id !== m.id));
      toast.success('消息已删除');
    } catch (err) {
      toast.error(err instanceof ApiError && err.code === 'FORBIDDEN' ? '只能删除自己的消息' : '删除失败，请稍后再试');
    }
  };

  /** 复制消息（卡片消息复制其分享链接；攻略卡片复制「标题 + 链接」，便于外部分发） */
  const copyMessage = async (m: LocalMessage): Promise<void> => {
    setActionMsgId(null);
    try {
      const card = parseChatCard(m.content);
      const text = card ? `${window.location.origin}/${card.url}` : m.content;
      const ok = await copyText(text);
      if (!ok) throw new Error('copy failed');
      setCopiedId(m.id);
      setTimeout(() => setCopiedId(null), 1200);
      toast.success(card ? '已复制分享链接' : '已复制');
    } catch {
      toast.error('复制失败');
    }
  };

  /** 点击图文分享卡片：优先走父级详情回调，兜底按 URL 跳转 */
  const openCard = (card: ChatCardPayload): void => {
    if (onOpenCard) {
      onOpenCard(card);
      return;
    }
    window.location.href = `/${card.url}`;
  };

  /** 退出/解散旅行 */
  const leaveCurrentTrip = async (): Promise<void> => {
    setLeaving(true);
    try {
      const res = await leaveTrip(tripId);
      toast.success(res.trip_deleted ? '旅行已解散，群聊已关闭' : '已退出旅行与群聊');
      onLeftTrip?.();
    } catch {
      toast.error('操作失败，请稍后再试');
    } finally {
      setLeaving(false);
      setConfirmLeave(false);
    }
  };

  /** 渲染分块：按天分组 + 同日 5 分钟间隔显示时间；同人连续消息（≤5 分钟无分隔）合并为紧凑显示 */
  const renderTimeline = (): React.ReactNode[] => {
    const out: React.ReactNode[] = [];
    let prevDay = '';
    let prevTs = 0;
    let prevUserId: number | null = null;
    messages.forEach((m, i) => {
      const day = formatChatDay(m.created_at);
      const ts = new Date(m.created_at).getTime();
      let separated = false;
      if (day !== prevDay) {
        out.push(
          <p key={`day-${m.id}`} className="my-2.5 text-center">
            <span className="rounded-full bg-ink/5 px-2.5 py-0.5 text-[10px] font-semibold text-ink-soft/80">{day}</span>
          </p>,
        );
        prevDay = day;
        prevTs = 0;
        prevUserId = null;
        separated = true;
      } else if (ts - prevTs > 5 * 60 * 1000) {
        out.push(
          <p key={`t-${m.id}`} className="my-2 text-center text-[10px] text-ink-soft/70">
            {formatChatClock(m.created_at)}
          </p>,
        );
        separated = true;
      }
      // 连续消息合并：同一发送者且与上一条间隔 ≤5 分钟（中间无日期/时间分隔）→ 隐藏头像与昵称、收紧气泡间距
      const compact = !separated && prevUserId === m.user.id && prevTs !== 0 && ts - prevTs <= 5 * 60 * 1000;
      prevTs = ts;
      prevUserId = m.user.id;
      out.push(renderMessage(m, i, compact));
    });
    return out;
  };

  const renderMessage = (m: LocalMessage, i: number, compact = false): React.ReactNode => {
    const mine = m.user.id === currentUserId;
    const canDelete = m.id < 0 || mine || isCreator;
    const menuOpen = actionMsgId === m.id;
    const card = m.pending || m.failed ? null : parseChatCard(m.content);
    return (
      <div key={`msg-${m.id}-${i}`}>
        <div className={cn('flex items-end gap-2', compact ? 'mb-1' : 'mb-2.5', mine && 'flex-row-reverse')}>
          {!mine ? (
            compact ? (
              <span className="w-6 shrink-0" aria-hidden />
            ) : m.is_ai ? (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-mint to-sky text-[13px] shadow-sm" aria-hidden>
                🤖
              </span>
            ) : (
              <UserAvatar name={m.user.nickname} url={m.user.avatar_url} size="sm" />
            )
          ) : null}
          <div className={cn('max-w-[75%]', mine && 'flex flex-col items-end')}>
            {!mine && !compact ? (
              <p className="mb-0.5 ml-1 flex items-center gap-1 text-[10px] text-ink-soft">
                {m.user.nickname}
                {m.is_ai ? <span className="rounded-full bg-mint/15 px-1 py-px text-[8px] font-bold text-mint-deep">AI</span> : null}
              </p>
            ) : null}
            {card ? (
              /* 分享卡片：旅行/攻略统一图文卡片（缩略图+标题+简介，点击打开详情） */
              <div className="relative">
                <button
                  type="button"
                  onClick={() => openCard(card)}
                  aria-label={card.kind === 'trip' ? `查看旅行：${card.title}` : `打开攻略：${card.title}`}
                  className={cn(
                    'block w-64 max-w-full overflow-hidden rounded-2xl bg-white text-left shadow-sm ring-1 ring-black/5 transition active:scale-[0.98]',
                    mine ? 'rounded-br-md' : 'rounded-bl-md',
                  )}
                >
                  {card.image ? (
                    <img src={card.image} alt="" loading="lazy" className="h-28 w-full object-cover" />
                  ) : (
                    <div className="flex h-16 w-full items-center justify-center bg-gradient-to-br from-mint/15 via-sky/10 to-coral/10 text-2xl">
                      {card.kind === 'guide' ? '📖' : '🧭'}
                    </div>
                  )}
                  <div className="px-3 py-2.5">
                    <p className="truncate text-[13px] font-bold text-ink">{card.title}</p>
                    {card.desc ? <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-soft">{card.desc}</p> : null}
                    <p className="mt-1.5 flex items-center gap-0.5 text-[10px] font-bold text-mint-deep">
                      <ExternalLink className="h-3 w-3" /> {card.kind === 'trip' ? '查看旅行详情' : '查看攻略详情'}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setActionMsgId(menuOpen ? null : m.id)}
                  aria-label="消息操作"
                  className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/35 text-white transition active:scale-90"
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setActionMsgId(menuOpen ? null : m.id)}
                disabled={m.pending}
                className={cn(
                  'block whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-left text-[13.5px] leading-relaxed shadow-sm transition active:scale-[0.98]',
                  mine
                    ? 'rounded-br-md bg-mint text-white'
                    : m.is_ai
                      ? 'rounded-bl-md bg-gradient-to-br from-mint/10 to-sky/10 text-ink ring-1 ring-mint/25'
                      : 'rounded-bl-md bg-white text-ink',
                  m.pending && 'opacity-60',
                  m.failed && 'bg-coral/10 text-ink ring-1 ring-coral/40',
                )}
              >
                {renderContent(m.content, mine)}
              </button>
            )}
            {/* 状态行：发送中 / 失败重试 / 时间 */}
            <div className={cn('mt-0.5 flex items-center gap-1 px-1 text-[10px] text-ink-soft/70', mine && 'flex-row-reverse')}>
              {m.pending ? (
                <span className="inline-flex items-center gap-0.5">
                  <Loader2 className="h-2.5 w-2.5 animate-spin" /> 发送中
                </span>
              ) : m.failed ? (
                <>
                  <span className="font-semibold text-coral">发送失败</span>
                  <button
                    type="button"
                    onClick={() => void retryMessage(m)}
                    className="inline-flex items-center gap-0.5 rounded-full bg-coral/10 px-1.5 py-0.5 font-semibold text-coral transition active:scale-95"
                  >
                    <RotateCcw className="h-2.5 w-2.5" /> 重试
                  </button>
                </>
              ) : null}
            </div>
            {/* 操作菜单：复制（卡片=复制链接）/ 删除 */}
            {menuOpen && !m.pending ? (
              <div className={cn('mt-1 flex items-center gap-1', mine && 'flex-row-reverse')}>
                <button
                  type="button"
                  onClick={() => void copyMessage(m)}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-white px-2.5 text-[11px] font-semibold text-ink shadow-sm ring-1 ring-black/5 transition active:scale-95"
                >
                  {copiedId === m.id ? <Check className="h-3 w-3 text-mint" /> : <Copy className="h-3 w-3" />}
                  {card ? '复制链接' : '复制'}
                </button>
                {canDelete ? (
                  <button
                    type="button"
                    onClick={() => void removeMessage(m)}
                    className="inline-flex h-7 items-center gap-1 rounded-full bg-white px-2.5 text-[11px] font-semibold text-coral shadow-sm ring-1 ring-black/5 transition active:scale-95"
                  >
                    <Trash2 className="h-3 w-3" /> 删除
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    // h-full 撑满父容器（ChatView 的 flex-1 包装 div 非 flex，flex-1 在其内无效会导致输入条悬空；抽屉内嵌场景父为 flex，flex-1 继续生效）
    <div className="flex h-full min-h-0 w-full flex-1 flex-col">
      {/* 顶部信息条：集合信息 + 成员 */}
      <div className="relative mb-2 shrink-0 rounded-2xl bg-white px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold text-ink">
              💬 {title ?? '旅行群聊'}
              {tripInfo ? <span className="ml-1 font-normal text-ink-soft">· {formatDateTimeCN(tripInfo.gather_at ?? tripInfo.depart_date)}</span> : null}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5">
              {tripInfo?.gather_place_name ? (
                <p className="flex min-w-0 items-center gap-1 truncate text-[11px] text-ink-soft">
                  <MapPin className="h-3 w-3 shrink-0 text-coral" />
                  <span className="truncate">集合点：{tripInfo.gather_place_name}</span>
                  {tripInfo.gather_at ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5">
                      <Clock className="h-3 w-3 text-sky" />
                      {formatDateTimeCN(tripInfo.gather_at)}
                    </span>
                  ) : null}
                </p>
              ) : null}
              {tripEnded ? (
                <span className="shrink-0 rounded-full bg-ink/5 px-1.5 py-0.5 text-[9px] font-bold text-ink-soft">行程已结束</span>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void doSummarize()}
            disabled={summarizing}
            aria-label="AI 总结群聊"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky/15 text-sky transition active:scale-95 disabled:opacity-50"
          >
            {summarizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setBillOpen(true)}
            aria-label="打开旅行工具箱（AA账单/清单/预算）"
            className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-sun/20 px-3 text-xs font-bold text-amber-700 transition active:scale-95"
          >
            <ReceiptText className="h-3.5 w-3.5" /> 账单
          </button>
          <button
            type="button"
            onClick={() => setMembersOpen((v) => !v)}
            className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-mint/10 px-3 text-xs font-bold text-mint-deep transition active:scale-95"
          >
            <Users className="h-3.5 w-3.5" /> {members.length}
          </button>
        </div>
        {/* 成员面板（群信息页） */}
        {membersOpen ? (
          <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-2xl bg-white p-2 shadow-lg ring-1 ring-black/5">
            <div className="mb-1 flex items-center justify-between px-2 pt-1">
              <p className="text-xs font-bold text-ink">群成员 · {members.length} 人</p>
              <button type="button" aria-label="关闭" onClick={() => setMembersOpen(false)}>
                <X className="h-4 w-4 text-ink-soft" />
              </button>
            </div>
            {members.map((m) => {
              const creatorMark =
                tripInfo != null && ((m.user_id != null && m.user_id === tripInfo.creator_id) || (tripInfo.creator_name != null && m.name === tripInfo.creator_name));
              return (
                <div key={m.id} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
                  <UserAvatar name={m.name} url={m.avatar_url} size="sm" />
                  <p className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink">
                    {m.name}
                    {m.user_id === currentUserId ? <span className="ml-1 text-[10px] font-normal text-ink-soft">（我）</span> : null}
                  </p>
                  {creatorMark ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-sun/15 px-1.5 py-0.5 text-[9px] font-bold text-[#b45309]">
                      <Crown className="h-2.5 w-2.5" /> 发起人
                    </span>
                  ) : null}
                </div>
              );
            })}
            {/* 退出群聊/旅行 入口 */}
            <div className="mt-1 border-t border-black/5 px-2 pt-2 pb-1">
              {confirmLeave ? (
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 text-[11px] font-semibold text-ink">
                    {isCreator ? '解散后群聊与旅行将关闭，确定解散？' : '确定退出该旅行与群聊？'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(false)}
                    className="h-8 shrink-0 rounded-full bg-ink/5 px-3 text-[11px] font-bold text-ink transition active:scale-95"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => void leaveCurrentTrip()}
                    disabled={leaving}
                    className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-coral px-3 text-[11px] font-bold text-white transition active:scale-95 disabled:opacity-50"
                  >
                    {leaving ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                    {isCreator ? '解散' : '退出'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmLeave(true)}
                  className="w-full rounded-xl px-2 py-2 text-left text-[12px] font-bold text-coral transition active:bg-coral/5"
                >
                  {isCreator ? '解散旅行（群聊将关闭）' : '退出旅行与群聊'}
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* 消息时间线（滚到顶部自动加载更早） */}
      <div
        ref={listRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-2xl bg-white/60 px-3 py-3"
        onScroll={(e) => {
          const el = e.currentTarget;
          if (hasMore && !loadingMore && el.scrollTop < 48) void loadMore();
        }}
        onClick={() => setActionMsgId(null)}
      >
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-ink-soft">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> 消息加载中…
          </div>
        ) : (
          <>
            {loadingMore ? (
              <p className="mb-3 flex items-center justify-center gap-1 text-[11px] text-ink-soft">
                <Loader2 className="h-3 w-3 animate-spin" /> 加载更早消息…
              </p>
            ) : hasMore ? (
              <button
                type="button"
                onClick={() => void loadMore()}
                className="mx-auto mb-3 flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-ink-soft shadow-sm transition active:scale-95"
              >
                加载更早消息
              </button>
            ) : messages.length > 0 ? (
              <p className="mb-3 text-center text-[10px] text-ink-soft/60">— 已经到最早的消息啦 —</p>
            ) : null}

            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-soft">
                <span className="text-3xl">🏕️</span>
                <p className="text-xs">群里还很安静，打个招呼吧～</p>
              </div>
            ) : (
              renderTimeline()
            )}

            {/* AI 助手思考中 */}
            {aiThinking ? (
              <div className="mb-2.5 flex items-end gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-mint to-sky text-[13px] shadow-sm" aria-hidden>
                  🤖
                </span>
                <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md bg-gradient-to-br from-mint/10 to-sky/10 px-3.5 py-2 text-[12px] font-semibold text-mint-deep ring-1 ring-mint/25">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> AI 助手正在思考…
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>

      {/* 快捷表情条 */}
      {emojiOpen ? (
        <div className="flex shrink-0 flex-wrap gap-1.5 rounded-2xl bg-white p-2.5 shadow-sm">
          {QUICK_EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => {
                setInput((v) => (v + e).slice(0, 500));
                inputRef.current?.focus();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-xl transition active:scale-90 active:bg-mint/10"
            >
              {e}
            </button>
          ))}
        </div>
      ) : null}

      {/* 输入条（44px+ 触控，贴底避让安全区；键盘弹起时由 data-kb-open 归零安全区，避免键盘上方出现缝隙） */}
      <div
        className="flex shrink-0 items-center gap-2 pt-2"
        style={{ paddingBottom: 'var(--kb-safe, env(safe-area-inset-bottom, 0px))' }}
      >
        <button
          type="button"
          aria-label="表情"
          onClick={() => setEmojiOpen((v) => !v)}
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-ink-soft shadow-sm transition active:scale-90',
            emojiOpen && 'bg-mint/10 text-mint-deep',
          )}
        >
          <Smile className="h-5 w-5" />
        </button>
        <button
          type="button"
          aria-label={aiMode ? '关闭 AI 助手提问模式' : '开启 AI 助手提问模式'}
          aria-pressed={aiMode}
          onClick={() => {
            setAiMode((v) => !v);
            inputRef.current?.focus();
          }}
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm transition active:scale-90',
            aiMode ? 'bg-mint text-white shadow-[0_4px_12px_rgba(16,185,129,0.35)]' : 'bg-white text-ink-soft',
          )}
        >
          <Bot className="h-5 w-5" />
        </button>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          onFocus={() => setTimeout(() => scrollToBottom(), 250)}
          maxLength={500}
          placeholder={aiMode ? '问 AI 助手，如：集合点附近有什么好吃的？' : '说点什么…'}
          enterKeyHint="send"
          className={cn(
            'h-11 min-w-0 flex-1 rounded-full bg-white px-4 text-[14px] text-ink outline-none ring-mint/30 transition focus:ring-2',
            aiMode && 'ring-2 ring-mint/40',
          )}
        />
        <button
          type="button"
          aria-label={aiMode ? '向 AI 助手提问' : '发送'}
          onClick={() => void send()}
          disabled={!input.trim() || sending}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mint text-white shadow-[0_4px_12px_rgba(16,185,129,0.35)] transition active:scale-90 disabled:opacity-40"
        >
          {aiMode ? <Sparkles className="h-4.5 w-4.5" /> : <SendHorizonal className="h-4.5 w-4.5" />}
        </button>
      </div>

      {/* 旅行工具箱：AA 账单 / 物品清单 / 预算（群聊内「账单」入口） */}
      <BottomSheet open={billOpen} onClose={() => setBillOpen(false)} title="旅行工具箱" size="full">
        <div className="flex h-full min-h-0 flex-col px-1">
          {billOpen ? (
            <TripTools
              tripId={tripId}
              currentUserId={currentUserId ?? 0}
              initialBudget={tripInfo?.budget ?? null}
            />
          ) : null}
        </div>
      </BottomSheet>
    </div>
  );
}
