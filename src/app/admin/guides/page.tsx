'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminGet, adminSend, type AdminGuide, type PageResult } from '../admin-client';
import { AdminPagination } from '../pagination';

/** 攻略管理：列表 / 搜索 / 下架恢复 / 公开私密 / 删除 */
export default function AdminGuidesPage(): React.ReactElement {
  const [data, setData] = useState<PageResult<AdminGuide> | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [isPublic, setIsPublic] = useState('');
  const [source, setSource] = useState('');
  const [sort, setSort] = useState('latest');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '10', sort });
      if (q.trim()) sp.set('q', q.trim());
      if (status) sp.set('status', status);
      if (isPublic) sp.set('is_public', isPublic);
      if (source) sp.set('source', source);
      setData(await adminGet<PageResult<AdminGuide>>(`/admin/api/guides?${sp.toString()}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    }
  }, [page, q, status, isPublic, source, sort]);

  useEffect(() => {
    void load();
  }, [load]);

  async function patch(g: AdminGuide, body: Record<string, unknown>): Promise<void> {
    setBusyId(g.id);
    setError('');
    try {
      await adminSend(`/admin/api/guides/${g.id}`, 'PATCH', body);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  }

  const doDelete = async (g: AdminGuide): Promise<void> => {
    if (!window.confirm(`确定删除攻略「${g.title}」？删除后不可恢复。`)) return;
    setBusyId(g.id);
    try {
      await adminSend(`/admin/api/guides/${g.id}`, 'DELETE');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败');
    } finally {
      setBusyId(null);
    }
  };

  const allChecked = (data?.items.length ?? 0) > 0 && selected.size === data!.items.length;

  const toggleAll = (): void => {
    if (allChecked) setSelected(new Set());
    else setSelected(new Set(data!.items.map((g) => g.id)));
  };

  const toggleOne = (id: number): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const doBatch = async (action: 'delete' | 'remove' | 'restore'): Promise<void> => {
    const ids = [...selected];
    const label = action === 'delete' ? '删除' : action === 'remove' ? '下架' : '恢复';
    if (!window.confirm(`确定批量${label}选中的 ${ids.length} 条攻略？`)) return;
    setBatchBusy(true);
    setError('');
    try {
      await adminSend('/admin/api/guides/batch', 'POST', { ids, action });
      setSelected(new Set());
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '批量操作失败');
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">攻略管理</h1>
        <p className="mt-1 text-sm text-slate-500">公开/私密与上下架审核；下架后除作者外不可见</p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="搜索攻略标题"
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
          <option value="removed">已下架</option>
        </select>
        <select
          value={isPublic}
          onChange={(e) => {
            setIsPublic(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-emerald-400"
        >
          <option value="">全部可见性</option>
          <option value="true">公开</option>
          <option value="false">私密</option>
        </select>
        <select
          value={source}
          onChange={(e) => {
            setSource(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-emerald-400"
        >
          <option value="">全部来源</option>
          <option value="ai">✨ AI</option>
          <option value="custom">✏️ 自定义</option>
        </select>
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-emerald-400"
        >
          <option value="latest">最新</option>
          <option value="score">评分最高</option>
          <option value="likes">点赞最多</option>
          <option value="comments">评论最多</option>
        </select>
      </div>

      {error && <div className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600">{error}</div>}

      {selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm">
          <span className="font-medium text-emerald-700">已选 {selected.size} 项</span>
          <button
            type="button"
            disabled={batchBusy}
            onClick={() => void doBatch('remove')}
            className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-amber-600 disabled:opacity-50"
          >
            批量下架
          </button>
          <button
            type="button"
            disabled={batchBusy}
            onClick={() => void doBatch('restore')}
            className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-sky-600 disabled:opacity-50"
          >
            批量恢复
          </button>
          <button
            type="button"
            disabled={batchBusy}
            onClick={() => void doBatch('delete')}
            className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-rose-600 disabled:opacity-50"
          >
            批量删除
          </button>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
          >
            取消选择
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="w-10 px-3 py-3">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={toggleAll}
                  className="h-4 w-4 accent-emerald-500"
                  aria-label="全选"
                />
              </th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">标题</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">作者</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">来源</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">可见性</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">状态</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">评分</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">赞/评</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">创建时间</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {(data?.items ?? []).map((g) => {
              const removed = g.status === 'removed';
              return (
                <tr key={g.id} className={removed ? 'bg-rose-50/30 hover:bg-rose-50/50' : 'hover:bg-slate-50/60'}>
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      checked={selected.has(g.id)}
                      onChange={() => toggleOne(g.id)}
                      className="h-4 w-4 accent-emerald-500"
                      aria-label={`选择攻略 ${g.title}`}
                    />
                  </td>
                  <td className="max-w-[240px] px-4 py-3">
                    <a
                      href={`/?guide=${g.id}`}
                      target="_blank"
                      rel="noreferrer"
                      title="查看攻略"
                      className="block truncate font-medium text-emerald-600 hover:underline"
                    >
                      {g.title}
                    </a>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{g.author}</td>
                  <td className="px-4 py-3">
                    {g.source === 'custom' ? (
                      <span className="inline-block whitespace-nowrap rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-600">✏️ 自定义</span>
                    ) : (
                      <span className="inline-block whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-600">✨ AI</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {g.is_public ? (
                      <span className="inline-block whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-600">🌐 公开</span>
                    ) : (
                      <span className="inline-block whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">🔒 私密</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {removed ? (
                      <span className="inline-block whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-600">已下架</span>
                    ) : (
                      <span className="inline-block whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-600">正常</span>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-600">{g.score}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-xs text-slate-500">
                    ❤️ {g.like_count} · 💬 {g.comment_count}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400">{new Date(g.created_at).toLocaleString('zh-CN')}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button
                        disabled={busyId === g.id}
                        onClick={() => void patch(g, { status: removed ? 'active' : 'removed' })}
                        className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium disabled:opacity-50 ${
                          removed
                            ? 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                            : 'bg-amber-50 text-amber-600 hover:bg-amber-100'
                        }`}
                      >
                        {removed ? '恢复' : '下架'}
                      </button>
                      <button
                        disabled={busyId === g.id}
                        onClick={() => void patch(g, { is_public: !g.is_public })}
                        className="whitespace-nowrap rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 disabled:opacity-50"
                      >
                        {g.is_public ? '转私密' : '转公开'}
                      </button>
                      <button
                        disabled={busyId === g.id}
                        onClick={() => void doDelete(g)}
                        className="whitespace-nowrap rounded-lg px-2 py-1 text-xs text-rose-500 transition hover:bg-rose-50 disabled:opacity-50"
                      >
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {data && data.items.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-sm text-slate-400">
                  暂无攻略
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
