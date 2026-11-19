'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { fetchMyTrips } from '@/lib/api';
import type { CurrentUser, MyTripItem } from '@/lib/types';
import { cn } from '@/lib/utils';

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function ymKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

function dayKey(y: number, m: number, d: number): string {
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}

function todayKey(): string {
  const d = new Date();
  return dayKey(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * 行程日历：月视图打点（发起=实心薄荷、参加=描边；过去日期灰色），
 * 点击日期展示当天旅行列表，点旅行进入详情。
 */
export function TripCalendar(props: {
  user: CurrentUser | null;
  refreshKey?: number;
  onOpenPoi: (poiId: number) => void;
}) {
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [selectedDay, setSelectedDay] = useState<string>(todayKey());
  const [trips, setTrips] = useState<MyTripItem[]>([]);
  const [loading, setLoading] = useState(false);

  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const monthKey = ymKey(cursor);
  const from = `${y}-${pad(m + 1)}-01`;
  const to = `${y}-${pad(m + 1)}-${new Date(y, m + 1, 0).getDate()}`;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchMyTrips({ from, to });
      setTrips(res.trips);
    } catch {
      toast.error('行程加载失败');
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    if (props.user) void load();
  }, [props.user, monthKey, props.refreshKey, load]);

  // 日期 -> 行程
  const byDay = useMemo(() => {
    const map = new Map<string, MyTripItem[]>();
    for (const t of trips) {
      const arr = map.get(t.depart_date) ?? [];
      arr.push(t);
      map.set(t.depart_date, arr);
    }
    return map;
  }, [trips]);

  // 日历格子（含上月填充）
  const cells = useMemo(() => {
    const first = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const arr: Array<{ key: string; day: number; inMonth: boolean }> = [];
    for (let i = 0; i < first; i++) {
      arr.push({ key: `pad-${i}`, day: 0, inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      arr.push({ key: dayKey(y, m, d), day: d, inMonth: true });
    }
    return arr;
  }, [y, m]);

  const today = todayKey();
  const dayTrips = byDay.get(selectedDay) ?? [];

  const shiftMonth = (delta: number) => {
    setCursor(new Date(y, m + delta, 1));
  };

  return (
    <div className="space-y-3">
      {/* 月份切换 */}
      <div className="flex items-center justify-between rounded-2xl bg-white px-3 py-2.5 shadow-sm">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-ink-soft transition active:scale-90"
          aria-label="上个月"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="text-sm font-extrabold text-ink">
          {y} 年 {m + 1} 月
        </span>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-ink-soft transition active:scale-90"
          aria-label="下个月"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* 星期头 */}
      <div className="grid grid-cols-7 gap-1 px-1 text-center text-[10px] font-bold text-ink-soft/70">
        {WEEK.map((w) => (
          <span key={w} className="py-0.5">
            {w}
          </span>
        ))}
      </div>

      {/* 日期格 */}
      <div className="grid grid-cols-7 gap-1 px-1">
        {cells.map((c) => {
          if (!c.inMonth) return <span key={c.key} className="h-11" />;
          const list = byDay.get(c.key) ?? [];
          const isCreator = list.some((t) => t.is_creator);
          const isJoiner = list.some((t) => !t.is_creator);
          const isPast = c.key < today;
          const selected = c.key === selectedDay;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => setSelectedDay(c.key)}
              className={cn(
                'relative flex h-11 flex-col items-center justify-center rounded-xl text-[13px] font-semibold transition active:scale-95',
                selected ? 'bg-mint text-white shadow-[0_4px_10px_rgba(16,185,129,0.35)]' : isPast ? 'text-ink-soft/40' : 'text-ink',
                !selected && list.length > 0 && 'bg-mint/8',
              )}
            >
              {c.day}
              {list.length > 0 && (
                <span className="absolute bottom-1 flex gap-0.5">
                  {isCreator && (
                    <span className={cn('h-1.5 w-1.5 rounded-full', selected ? 'bg-white' : 'bg-mint')} />
                  )}
                  {isJoiner && (
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full border',
                        selected ? 'border-white bg-transparent' : 'border-mint bg-transparent',
                      )}
                    />
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 图例 */}
      <div className="flex items-center justify-center gap-4 px-1 text-[10px] text-ink-soft">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-mint" /> 我发起
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full border border-mint" /> 我参加
        </span>
        {loading && <span className="text-ink-soft/70">加载中…</span>}
      </div>

      {/* 当天行程 */}
      <div className="space-y-2">
        <h3 className="px-1 pt-1 text-xs font-bold text-ink-soft">{selectedDay} 的行程</h3>
        {dayTrips.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink/10 bg-white/60 px-4 py-6 text-center text-xs text-ink-soft">
            这天还没有行程安排
          </div>
        ) : (
          dayTrips.map((t) => (
            <button
              key={t.trip_id}
              type="button"
              onClick={() => props.onOpenPoi(t.poi_id)}
              className="flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm transition active:scale-[0.99]"
            >
              <div
                className={cn(
                  'flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl text-white',
                  t.trip_status === 'past' ? 'bg-ink/35' : 'bg-mint',
                )}
              >
                <span className="text-sm font-extrabold leading-none">{selectedDay.slice(8)}</span>
                <span className="mt-0.5 text-[9px] opacity-90">{t.trip_status === 'past' ? '已结束' : t.is_creator ? '发起' : '参加'}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold text-ink">{t.poi_name}</p>
                <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-ink-soft">
                  <MapPin className="h-3 w-3 shrink-0" />
                  {t.gather_place_name || t.city} · {t.participant_count}/{t.max_people} 人
                </p>
              </div>
              {t.trip_status === 'past' ? (
                <span className="shrink-0 rounded-full bg-ink/8 px-2 py-0.5 text-[10px] font-bold text-ink-soft">已结束</span>
              ) : (
                <span className="shrink-0 rounded-full bg-mint/10 px-2 py-0.5 text-[10px] font-bold text-mint-deep">进行中</span>
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
