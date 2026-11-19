'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminGet, adminSend, type AdminUser, type PageResult } from '../admin-client';
import { AdminPagination } from '../pagination';

/** 用户管理：注册用户列表（含参与统计、禁用/启用） */
export default function AdminUsersPage(): React.ReactElement {
  const [data, setData] = useState<PageResult<AdminUser> | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '10' });
      if (q.trim()) sp.set('q', q.trim());
      if (status) sp.set('status', status);
      setData(await adminGet<PageResult<AdminUser>>(`/admin/api/users?${sp.toString()}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    }
  }, [page, q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleStatus(u: AdminUser): Promise<void> {
    const next = u.status === 'disabled' ? 'active' : 'disabled';
    const ok = window.confirm(
      next === 'disabled'
        ? `确定禁用用户「${u.nickname}」？禁用后其登录会话立即失效，无法登录。`
        : `确定启用用户「${u.nickname}」？`,
    );
    if (!ok) return;
    setBusyId(u.id);
    setError('');
    try {
      await adminSend(`/admin/api/users/${u.id}`, 'PATCH', { status: next });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">用户管理</h1>
        <p className="mt-1 text-sm text-slate-500">注册用户一览（手机号已脱敏，模拟登录 openid 为 dev: 前缀）</p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="搜索昵称/用户名/手机号/openid"
          className="h-9 w-64 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-emerald-400"
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-emerald-400"
        >
          <option value="">全部状态</option>
          <option value="active">正常</option>
          <option value="disabled">已禁用</option>
        </select>
      </div>

      {error && <div className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600">{error}</div>}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="whitespace-nowrap px-4 py-3 font-medium">用户</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">实名</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">手机号</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">积分</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">内容（攻略/旅行/收藏）</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">状态</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">注册时间</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {(data?.items ?? []).map((u) => {
              const disabled = u.status === 'disabled';
              return (
                <tr key={u.id} className={disabled ? 'bg-rose-50/30 hover:bg-rose-50/50' : 'hover:bg-slate-50/60'}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      {u.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={u.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-700">
                          {u.nickname.slice(0, 1)}
                        </span>
                      )}
                      <div>
                        <p className="font-medium text-slate-800">{u.nickname}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {u.real_name_verified ? (
                      <span className="inline-block whitespace-nowrap rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-600">
                        {u.real_name ? `${u.real_name.slice(0, 1)}*` : '已实名'}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-300">未实名</span>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">{u.phone ?? '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className="tabular-nums text-xs text-slate-500">{u.points} 分</span>
                      {u.create_trip_banned_until && new Date(u.create_trip_banned_until) > new Date() && (
                        <span
                          className="rounded-full bg-rose-50 px-2 py-0.5 text-xs text-rose-500"
                          title={`禁发起至 ${new Date(u.create_trip_banned_until).toLocaleString('zh-CN')}`}
                        >
                          禁发起
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                    📄 {u.guide_count} · 🚶 {u.trip_count} · 💗 {u.favorite_count}
                  </td>
                  <td className="px-4 py-3">
                    {disabled ? (
                      <span className="inline-block whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-600">已禁用</span>
                    ) : (
                      <span className="inline-block whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-600">正常</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">{new Date(u.created_at).toLocaleString('zh-CN')}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() => void toggleStatus(u)}
                      className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${
                        disabled
                          ? 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                          : 'bg-rose-50 text-rose-600 hover:bg-rose-100'
                      }`}
                    >
                      {disabled ? '启用' : '禁用'}
                    </button>
                  </td>
                </tr>
              );
            })}
            {data && data.items.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                  暂无用户
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {data && <AdminPagination page={page} total={data.total} pageSize={data.page_size} onPage={setPage} />}
    </div>
  );
}
