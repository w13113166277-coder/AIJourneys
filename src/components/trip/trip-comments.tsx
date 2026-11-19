'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { SendHorizonal } from 'lucide-react';
import { toast } from 'sonner';
import type { TripCommentItem } from '@/lib/types';
import { fetchTripComments, postTripComment, ApiError } from '@/lib/api';
import { UserAvatar } from '@/components/user/user-avatar';

/** 相对时间：刚刚 / N分钟前 / N小时前 / N天前 */
function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} 天前`;
  return new Date(iso).toLocaleDateString('zh-CN');
}

interface TripCommentsProps {
  tripId: number;
}

/** 搭子留言板（仅参与者可读写，由服务端把关） */
export function TripComments({ tripId }: TripCommentsProps) {
  const [comments, setComments] = useState<TripCommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchTripComments(tripId);
      setComments(res.comments);
      setForbidden(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setForbidden(true);
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [comments.length]);

  const send = async (): Promise<void> => {
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    try {
      const res = await postTripComment(tripId, content);
      setComments((prev) => [...prev, res.comment]);
      setDraft('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '发送失败');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <p className="py-6 text-center text-xs text-ink-soft">留言加载中…</p>;
  }
  if (forbidden) {
    return <p className="py-6 text-center text-xs text-ink-soft">参加旅行后即可查看留言板</p>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1 py-2">
        {comments.length === 0 && (
          <p className="py-8 text-center text-xs text-ink-soft">还没有留言，来打个招呼吧 👋</p>
        )}
        {comments.map((c) => (
          <div key={c.id} className="flex gap-2.5">
            <UserAvatar name={c.user?.nickname ?? '驴友'} url={c.user?.avatar_url ?? null} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-semibold text-ink">{c.user?.nickname ?? '驴友'}</span>
                <span className="text-[10px] text-ink-soft/70">{relativeTime(c.created_at)}</span>
              </div>
              <p className="mt-0.5 whitespace-pre-wrap rounded-xl rounded-tl-none bg-white px-3 py-2 text-[13px] leading-relaxed text-ink shadow-sm">
                {c.content}
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-ink/5 pt-3">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void send();
          }}
          maxLength={500}
          placeholder="和搭子们说点什么…"
          className="h-10 flex-1 rounded-full bg-white px-4 text-[13px] text-ink outline-none ring-mint/30 transition focus:ring-2"
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={!draft.trim() || sending}
          aria-label="发送"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-mint text-white transition active:scale-90 disabled:opacity-40"
        >
          <SendHorizonal className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
