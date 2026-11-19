'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminGet, adminSend, type AdminComment, type PageResult } from '../admin-client';
import { AdminPagination } from '../pagination';

/** 评论管理：全部攻略评论搜索 / 删除（删除顶层评论级联其回复） */
export default function AdminCommentsPage(): React.ReactElement {
  const [data, setData] = useState<PageResult<AdminComment> | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '10' });
      if (q.trim()) sp.set('q', q.trim());
      setData(await adminGet<PageResult<AdminComment>>(`/admin/api/comments?${sp.toString()}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    }
  }, [page, q]);

  useEffect(() => {
    void load();
  }, [load]);

  async function doDelete(c: AdminComment): Promise<void> {
    const tip = c.parent_id == null ? '该评论为顶层评论，删除将同时删除其下全部回复。' : '';
    if (!window.confirm(`确定删除这条评论？${tip}`)) return;
    setBusyId(c.id);
    setError('');
    try {
      await adminSend(`/admin/api/comments/${c.id}`, 'DELETE');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">评论管理</h1>
        <p className="mt-1 text-sm text-slate-500">处理违规攻略评论；删除顶层评论会级联删除其回复</p>
      </div>

      <div className="mb-4">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="搜索评论内容"
          className="h-9 w-64 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-emerald-400"
        />
      </div>

      {error && <div className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600">{error}</div>}

      <div className="space-y-3">
        {(data?.items ?? []).map((c) => (
          <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-medium text-slate-600">{c.author_name}</span>
                  <span>·</span>
                  <span className="max-w-[260px] truncate">评论于《{c.guide_title}》</span>
                  {c.parent_id != null && (
            <span className="inline-block whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">回复</span>
                  )}
                  <span>·</span>
                  <span>{new Date(c.created_at).toLocaleString('zh-CN')}</span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-slate-800">{c.content}</p>
              </div>
              <button
                type="button"
                disabled={busyId === c.id}
                onClick={() => void doDelete(c)}
                className="shrink-0 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-100 disabled:opacity-50"
              >
                删除
              </button>
            </div>
          </div>
        ))}
        {data && data.items.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-14 text-center text-sm text-slate-400">
            暂无评论
          </div>
        )}
      </div>

      {data && <AdminPagination page={page} total={data.total} pageSize={data.page_size} onPage={setPage} />}
    </div>
  );
}
