'use client';

import { useState } from 'react';
import { CalendarDays, CalendarPlus, Link2, MapPin, MessageCircle, MessagesSquare, Share2, Users } from 'lucide-react';
import { toast } from 'sonner';
import type { MyTripItem } from '@/lib/types';
import { formatDateCN, formatGatherTime } from '@/lib/geo';
import { buildTripShareUrl, shareLink, shareResultToast } from '@/lib/share';
import { downloadTripIcs } from '@/lib/trip-calendar';
import { buildTripCardMessage } from '@/lib/chat-cards';
import { sendChatMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * 我的行程卡（行程 Tab / 消息 Tab / 小背包抽屉复用）
 * 左侧点击打开游玩点详情，右侧群聊/分享按钮；下方插槽用于评价/退出等操作。
 * 分享支持两种形态：复制链接 / 以图文卡片发送到本行程群聊。
 */
export function TripCard(props: {
  item: MyTripItem;
  onOpenPoi: (poiId: number) => void;
  onOpenChat: (trip: MyTripItem) => void;
  children?: React.ReactNode;
}) {
  const item = props.item;
  const [shareOpen, setShareOpen] = useState(false);
  const [sending, setSending] = useState(false);

  /** 分享旅行到微信：系统分享面板优先，降级复制链接 */
  const onShare = async (): Promise<void> => {
    setShareOpen(false);
    const url = buildTripShareUrl({ poiId: item.poi_id, tripId: item.trip_id });
    const result = await shareLink({
      title: `${item.poi_name}｜约伴出行`,
      text: `${item.poi_name} · ${item.depart_date.slice(5).replace('-', '月')}日出发 · ${item.participant_count}/${item.max_people}人 · 集合：${item.gather_place_name}`,
      url,
    });
    const tip = shareResultToast(result);
    if (tip) {
      if (result === 'failed') toast.error(tip);
      else toast.success(tip);
    }
  };

  /** 分享旅行到本群：图文卡片消息（标题+简介+缩略图） */
  const onShareToChat = async (): Promise<void> => {
    if (sending) return;
    setSending(true);
    try {
      const content = buildTripCardMessage({
        poiId: item.poi_id,
        tripId: item.trip_id,
        poiName: item.poi_name,
        departDate: item.depart_date,
        maxPeople: item.max_people,
        participantCount: item.participant_count,
        gatherPlace: item.gather_place_name,
        gatherAt: item.gather_at,
        creatorName: item.creator_name,
        image: item.poi_image,
      });
      await sendChatMessage(item.trip_id, content);
      setShareOpen(false);
      toast.success('已作为图文卡片分享到群聊');
    } catch {
      toast.error('发送失败，请稍后再试');
    } finally {
      setSending(false);
    }
  };

  /** 导出 .ics 日历文件：导入系统日历，自动带集合时间/地点与提前提醒 */
  const onAddCalendar = (): void => {
    setShareOpen(false);
    try {
      downloadTripIcs({
        tripId: item.trip_id,
        poiId: item.poi_id,
        poiName: item.poi_name,
        city: item.city,
        departDate: item.depart_date,
        gatherPlace: item.gather_place_name,
        gatherAt: item.gather_at,
        maxPeople: item.max_people,
        participantCount: item.participant_count,
        creatorName: item.creator_name,
        budget: item.budget,
      });
      toast.success('已生成日历文件，导入即可添加出发提醒');
    } catch {
      toast.error('日历文件生成失败');
    }
  };

  return (
    <div className="rounded-2xl bg-white p-3.5 shadow-sm shadow-ink/[0.04]">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => props.onOpenPoi(item.poi_id)}
          className="tap-highlight-none block min-w-0 flex-1 text-left transition active:scale-[0.99]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-mint/30 to-mint/50 text-xl">
              {item.poi_image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.poi_image} alt={item.poi_name} className="h-full w-full object-cover" loading="lazy" />
              ) : (
                '🧭'
              )}
            </div>
            <div className="min-w-0 flex-1">
              {/* 第一行：目的地 + 状态徽章（与标题同层，不再混进日期行） */}
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-bold text-ink">{item.poi_name}</p>
                {item.is_creator && (
                  <span className="shrink-0 rounded-full bg-sun/15 px-1.5 py-px text-[10px] font-bold text-amber-700">我发起的</span>
                )}
                {item.trip_status === 'past' && (
                  <span className="shrink-0 rounded-full bg-ink/10 px-1.5 py-px text-[10px] font-semibold text-ink-soft">已结束</span>
                )}
              </div>
              {/* 第二行：出发日期（主信息，加粗）+ 人数（次信息） */}
              <p className="mt-1 flex items-center gap-2.5 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-ink">
                  <CalendarDays className="h-3.5 w-3.5 text-mint-deep" /> {formatDateCN(item.depart_date)}
                </span>
                <span className="inline-flex items-center gap-0.5 text-[11px] text-ink-soft">
                  <Users className="h-3 w-3" /> {item.participant_count}/{item.max_people} 人
                </span>
              </p>
              {/* 第三行：集合点 + 集合时间 */}
              {item.gather_place_name && item.gather_at && (
                <span className="mt-1 flex items-center gap-1 text-[11px] text-mint-deep">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">集合 {item.gather_place_name}</span>
                  <span className="shrink-0 text-ink-soft">🕐 {formatGatherTime(item.gather_at)}</span>
                </span>
              )}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => props.onOpenChat(item)}
          className={cn(
            'tap-highlight-none relative flex shrink-0 flex-col items-center gap-0.5 rounded-xl bg-sky/10 px-2.5 py-2 text-[10px] font-bold text-sky-700 transition active:scale-95',
          )}
        >
          <MessageCircle className="h-4 w-4" /> 群聊
          {(item.unread_count ?? 0) > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[9px] font-bold text-white">
              {(item.unread_count ?? 0) > 99 ? '99+' : item.unread_count}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setShareOpen((v) => !v)}
          aria-label="分享旅行"
          aria-expanded={shareOpen}
          className={cn(
            'tap-highlight-none flex shrink-0 flex-col items-center gap-0.5 rounded-xl px-2.5 py-2 text-[10px] font-bold transition active:scale-95',
            shareOpen ? 'bg-mint text-white' : 'bg-mint/10 text-mint-deep',
          )}
        >
          <Share2 className="h-4 w-4" /> 分享
        </button>
      </div>
      {shareOpen ? (
        <div className="mt-2 space-y-2 rounded-xl bg-cream/80 p-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onShare()}
              className="flex h-8 flex-1 items-center justify-center gap-1 rounded-full bg-white text-[11px] font-bold text-ink shadow-sm transition active:scale-95"
            >
              <Link2 className="h-3.5 w-3.5 text-mint-deep" /> 分享到微信
            </button>
            <button
              type="button"
              onClick={() => void onShareToChat()}
              disabled={sending}
              className="flex h-8 flex-1 items-center justify-center gap-1 rounded-full bg-mint text-[11px] font-bold text-white shadow-sm transition active:scale-95 disabled:opacity-60"
            >
              <MessagesSquare className="h-3.5 w-3.5" /> {sending ? '发送中…' : '发群聊·图文卡片'}
            </button>
          </div>
          <button
            type="button"
            onClick={onAddCalendar}
            className="flex h-8 w-full items-center justify-center gap-1 rounded-full bg-white text-[11px] font-bold text-ink shadow-sm transition active:scale-95"
          >
            <CalendarPlus className="h-3.5 w-3.5 text-sky-700" /> 添加到日历（.ics 提醒）
          </button>
        </div>
      ) : null}
      {props.children}
    </div>
  );
}
