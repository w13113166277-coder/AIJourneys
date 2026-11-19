'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { adminGet, type AdminStatsExt } from './admin-client';

const CARDS: Array<{
  key: keyof Pick<
    AdminStatsExt,
    'poi_count' | 'trip_count' | 'participant_count' | 'guide_count' | 'user_count' | 'favorite_count'
  >;
  label: string;
  icon: string;
  tint: string;
}> = [
  { key: 'poi_count', label: '游玩点', icon: '📍', tint: 'bg-emerald-50 text-emerald-600' },
  { key: 'trip_count', label: '旅行计划', icon: '🧭', tint: 'bg-sky-50 text-sky-600' },
  { key: 'participant_count', label: '参与人次', icon: '🙋', tint: 'bg-amber-50 text-amber-600' },
  { key: 'guide_count', label: 'AI 攻略', icon: '📝', tint: 'bg-violet-50 text-violet-600' },
  { key: 'user_count', label: '注册用户', icon: '👥', tint: 'bg-rose-50 text-rose-600' },
  { key: 'favorite_count', label: '收藏次数', icon: '💗', tint: 'bg-pink-50 text-pink-600' },
];

const SERIES = [
  { key: 'users' as const, label: '新用户', color: 'bg-rose-400' },
  { key: 'trips' as const, label: '新旅行', color: 'bg-sky-400' },
  { key: 'guides' as const, label: '新攻略', color: 'bg-violet-400' },
];

/** 近 7 天新增趋势（纯 CSS 分组柱状图） */
function TrendChart({ trend }: { trend: AdminStatsExt['trend'] }): React.ReactElement {
  const max = useMemo(() => {
    const m = Math.max(1, ...trend.flatMap((d) => [d.users, d.trips, d.guides]));
    return m;
  }, [trend]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">近 7 天新增趋势</h2>
          <p className="mt-0.5 text-xs text-slate-400">新用户 / 新旅行 / 新攻略</p>
        </div>
        <div className="flex items-center gap-3">
          {SERIES.map((s) => (
            <span key={s.key} className="flex items-center gap-1 text-[11px] text-slate-500">
              <span className={`h-2 w-2 rounded-full ${s.color}`} />
              {s.label}
            </span>
          ))}
        </div>
      </div>
      <div className="flex h-44 items-end gap-2 sm:gap-3">
        {trend.map((d) => (
          <div key={d.date} className="group flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <div className="flex h-32 w-full items-end justify-center gap-1">
              {SERIES.map((s) => {
                const v = d[s.key];
                return (
                  <div
                    key={s.key}
                    title={`${d.date} ${s.label}：${v}`}
                    className={`w-full max-w-[14px] rounded-t-md ${s.color} transition-all group-hover:opacity-80`}
                    style={{ height: `${Math.max(v > 0 ? 6 : 2, (v / max) * 100)}%` }}
                  />
                );
              })}
            </div>
            <span className="text-[10px] tabular-nums text-slate-400">{d.date.slice(5)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminDashboardPage(): React.ReactElement {
  const [stats, setStats] = useState<AdminStatsExt | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    adminGet<{ stats: AdminStatsExt }>('/admin/api/stats/overview')
      .then((r) => setStats(r.stats))
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">数据概览</h1>
        <p className="mt-1 text-sm text-slate-500">站点核心数据一览</p>
      </div>

      {error && <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600">{error}</div>}

      {!stats && !error && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/70" />
          ))}
        </div>
      )}

      {stats && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            {CARDS.map((c) => (
              <div key={c.key} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl text-lg ${c.tint}`}>
                  {c.icon}
                </div>
                <div className="text-2xl font-bold tabular-nums text-slate-900">{stats[c.key]}</div>
                <div className="mt-0.5 text-sm text-slate-500">{c.label}</div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-sm text-slate-500">活跃用户（30 天内）</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">{stats.active_user_count}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-sm text-slate-500">已禁用用户</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-rose-500">{stats.disabled_user_count}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-sm text-slate-500">攻略评论总数</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{stats.comment_count}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-sm text-slate-500">站内通知总数</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{stats.notification_count}</div>
            </div>
          </div>

          <div className="mt-4">
            <TrendChart trend={stats.trend} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-sm text-slate-500">进行中的旅行（未出发）</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">
                {stats.upcoming_trip_count}
              </div>
            </div>
            <Link
              href="/admin/broadcast"
              className="rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-emerald-300 hover:shadow-sm"
            >
              <div className="text-sm text-slate-500">全局通知广播</div>
              <div className="mt-1 text-lg font-bold text-slate-900">向全体活跃用户推送</div>
              <div className="mt-2 text-xs text-emerald-600">去发送系统通知 →</div>
            </Link>
            <Link
              href="/admin/comments"
              className="rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-emerald-300 hover:shadow-sm"
            >
              <div className="text-sm text-slate-500">评论内容审核</div>
              <div className="mt-1 text-lg font-bold text-slate-900">{stats.comment_count} 条评论</div>
              <div className="mt-2 text-xs text-emerald-600">去处理违规评论 →</div>
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
