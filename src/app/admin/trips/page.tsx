'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminGet, adminSend, type AdminParticipant, type AdminTrip, type PageResult } from '../admin-client';
import { AdminPagination } from '../pagination';
import { chinaTodayStr } from '@/lib/date';

type Scope = 'all' | 'upcoming' | 'past';

/** 旅行管理：列表 / 参与者抽屉 / 删除旅行 / 移除参与者 */
export default function AdminTripsPage(): React.ReactElement {
  const [data, setData] = useState<PageResult<AdminTrip> | null>(null);
  const [error, setError] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [drawerTrip, setDrawerTrip] = useState<AdminTrip | null>(null);
  const [participants, setParticipants] = useState<AdminParticipant[]>([]);
  const [drawerLoading, setDrawerLoading] = useState(false);
  /** 北京时间今天：status 仍是 open 但已出发的行程，后台展示为「已出发」 */
  const today = chinaTodayStr();

  const load = useCallback(async () => {
    setError('');
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '10' });
      if (scope !== 'all') sp.set('scope', scope);
      if (status) sp.set('status', status);
      setData(await adminGet<PageResult<AdminTrip>>(`/admin/api/trips?${sp.toString()}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    }
  }, [page, scope, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDrawer = async (trip: AdminTrip): Promise<void> => {
    setDrawerTrip(trip);
    setDrawerLoading(true);
    try {
      const r = await adminGet<{ participants: AdminParticipant[] }>(`/admin/api/trips/${trip.id}/participants`);
      setParticipants(r.participants);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载参与者失败');
    } finally {
      setDrawerLoading(false);
    }
  };

  const doDeleteTrip = async (trip: AdminTrip): Promise<void> => {
    if (!window.confirm(`确定删除 ${trip.depart_date} 前往「${trip.poi_name}」的旅行？参与者与留言将一并清理。`)) return;
    try {
      await adminSend(`/admin/api/trips/${trip.id}`, 'DELETE');
      setDrawerTrip(null);
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败');
    }
  };

  const doRemoveParticipant = async (p: AdminParticipant): Promise<void> => {
    if (!window.confirm(`确定移除参与者「${p.name}」？`)) return;
    try {
      await adminSend(`/admin/api/trips/participants/${p.id}`, 'DELETE');
      if (drawerTrip) {
        await openDrawer(drawerTrip);
        void load();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '移除失败');
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">旅行管理</h1>
        <p className="mt-1 text-sm text-slate-500">用户发起的同行旅行与参与者</p>
      </div>

      <div className="mb-4 flex gap-2">
        {(
          [
            ['all', '全部'],
            ['upcoming', '未出发'],
            ['past', '已结束'],
          ] as Array<[Scope, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => {
              setScope(k);
              setPage(1);
            }}
            className={`h-9 rounded-lg px-4 text-sm font-medium transition ${
              scope === k ? 'bg-emerald-500 text-white' : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-emerald-400"
        >
          <option value="">全部状态</option>
          <option value="open">报名中</option>
          <option value="closed">已截止</option>
        </select>
      </div>

      {error && <div className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600">{error}</div>}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">游玩点</th>
              <th className="px-4 py-3 font-medium">出发日期</th>
              <th className="px-4 py-3 font-medium">发起人</th>
              <th className="px-4 py-3 font-medium">人数</th>
              <th className="px-4 py-3 font-medium">状态</th>
              <th className="px-4 py-3 font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {(data?.items ?? []).map((t) => (
              <tr key={t.id} className="hover:bg-slate-50/60">
                <td className="max-w-[220px] px-4 py-3">
                  <span className="block truncate font-medium text-slate-800">{t.poi_name}</span>
                  <span className="text-xs text-slate-400">{t.poi_city}{t.title ? ` · ${t.title}` : ''}</span>
                </td>
                <td className="px-4 py-3 tabular-nums text-slate-600">{t.depart_date}</td>
                <td className="px-4 py-3 text-slate-600">
                  <span className="block">{t.creator_name}</span>
                  <span className="text-xs text-slate-400">{t.creator_contact}</span>
                </td>
                <td className="px-4 py-3 tabular-nums text-slate-600">
                  {t.participant_count}/{t.max_people}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      t.status === 'open'
                        ? t.depart_date < today
                          ? 'bg-amber-50 text-amber-600'
                          : 'bg-emerald-50 text-emerald-600'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {t.status === 'open' ? (t.depart_date < today ? '已出发' : '报名中') : '已截止'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => void openDrawer(t)}
                    className="mr-1 rounded-lg px-2 py-1 text-xs text-emerald-600 transition hover:bg-emerald-50"
                  >
                    参与者
                  </button>
                  <button
                    onClick={() => void doDeleteTrip(t)}
                    className="rounded-lg px-2 py-1 text-xs text-rose-500 transition hover:bg-rose-50"
                  >
                    删除
                  </button>
                </td>
              </tr>
            ))}
            {data && data.items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">
                  暂无旅行
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {data && <AdminPagination page={page} total={data.total} pageSize={data.page_size} onPage={setPage} />}

      {/* 参与者抽屉 */}
      {drawerTrip && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onClick={() => setDrawerTrip(null)}>
          <div
            className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">参与者</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {drawerTrip.poi_name} · {drawerTrip.depart_date} 出发
                </p>
              </div>
              <button
                onClick={() => setDrawerTrip(null)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-500"
              >
                关闭
              </button>
            </div>

            {drawerLoading ? (
              <p className="py-8 text-center text-sm text-slate-400">加载中…</p>
            ) : participants.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">暂无参与者</p>
            ) : (
              <div className="space-y-2">
                {participants.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3">
                    {p.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-700">
                        {p.name.slice(0, 1)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-800">{p.name}</p>
                      <p className="text-xs text-slate-400">{p.contact}</p>
                    </div>
                    <button
                      onClick={() => void doRemoveParticipant(p)}
                      className="rounded-lg px-2 py-1 text-xs text-rose-500 transition hover:bg-rose-50"
                    >
                      移除
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
