'use client';

import { useEffect, useState } from 'react';
import { Loader2, MessagesSquare } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { fetchMyTrips, sendChatMessage } from '@/lib/api';
import type { MyTripItem } from '@/lib/types';

/**
 * 「发送到群聊」选择器：把旅行/攻略图文卡片发到我的某个行程群聊。
 * 传入已序列化的卡片消息 content（buildTripCardMessage / buildGuideCardMessage）。
 */
export function ShareToChatSheet({
  open,
  cardContent,
  cardTitle,
  onClose,
  onSent,
}: {
  open: boolean;
  /** buildTripCardMessage / buildGuideCardMessage 生成的 JSON 字符串 */
  cardContent: string;
  /** 卡片标题（用于提示文案） */
  cardTitle: string;
  onClose: () => void;
  /** 发送成功回调（参数为目标 tripId），可用于跳进群聊 */
  onSent?: (tripId: number) => void;
}) {
  const [trips, setTrips] = useState<MyTripItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [sendingTo, setSendingTo] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetchMyTrips()
      .then((res) => setTrips(res.trips.filter((t) => t.trip_status === 'upcoming')))
      .catch(() => toast.error('行程加载失败'))
      .finally(() => setLoading(false));
  }, [open]);

  const send = async (tripId: number): Promise<void> => {
    setSendingTo(tripId);
    try {
      await sendChatMessage(tripId, cardContent);
      toast.success(`「${cardTitle}」已分享到群聊`);
      onClose();
      onSent?.(tripId);
    } catch {
      toast.error('发送失败，请稍后再试');
    } finally {
      setSendingTo(null);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="发送到群聊">
      <p className="mb-3 text-[12px] text-ink-soft">
        将以图文卡片形式分享「{cardTitle}」，选择要发送到的旅行群聊：
      </p>
      {loading ? (
        <div className="flex items-center justify-center py-10 text-ink-soft">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : trips.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-ink-soft">
          <MessagesSquare className="h-8 w-8 opacity-40" />
          <p className="text-xs">还没有进行中的行程，先去发起或加入一个吧</p>
        </div>
      ) : (
        <div className="flex max-h-[46dvh] flex-col gap-2 overflow-y-auto">
          {trips.map((t) => (
            <button
              key={t.trip_id}
              type="button"
              onClick={() => void send(t.trip_id)}
              disabled={sendingTo !== null}
              className="flex items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm ring-1 ring-black/5 transition active:scale-[0.98] disabled:opacity-60"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mint/10 text-lg">💬</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-ink">{t.poi_name}</span>
                <span className="mt-0.5 block text-[11px] text-ink-soft">
                  {t.depart_date.slice(5).replace('-', '/')} 出发 · {t.participant_count}/{t.max_people} 人
                </span>
              </span>
              {sendingTo === t.trip_id ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-mint" />
              ) : (
                <span className="shrink-0 rounded-full bg-mint/10 px-2.5 py-1 text-[11px] font-bold text-mint-deep">发送</span>
              )}
            </button>
          ))}
        </div>
      )}
    </BottomSheet>
  );
}
