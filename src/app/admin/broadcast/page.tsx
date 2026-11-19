'use client';

import { useState } from 'react';
import { adminSend } from '../admin-client';

/** 全局通知广播：向所有启用状态用户写入一条 type=admin 的站内通知 */
export default function AdminBroadcastPage(): React.ReactElement {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [doneCount, setDoneCount] = useState<number | null>(null);

  const titleValid = title.trim().length >= 2 && title.trim().length <= 64;
  const bodyValid = body.trim().length >= 2 && body.trim().length <= 500;

  async function submit(): Promise<void> {
    if (!titleValid || !bodyValid) {
      setError('标题需 2-64 字，正文需 2-500 字');
      return;
    }
    if (!window.confirm('确定向全部启用用户发送这条系统通知？发送后不可撤回。')) return;
    setSending(true);
    setError('');
    setDoneCount(null);
    try {
      const res = await adminSend<{ ok: boolean; count: number }>('/admin/api/notifications/broadcast', 'POST', {
        title: title.trim(),
        body: body.trim(),
        link: link.trim() || undefined,
      });
      setDoneCount(res.count);
      setTitle('');
      setBody('');
      setLink('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '发送失败');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">全局通知广播</h1>
        <p className="mt-1 text-sm text-slate-500">向全部启用状态用户推送一条系统通知，用户端「消息 · 通知」中可见</p>
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            通知标题 <span className="text-xs font-normal text-slate-400">{title.trim().length}/64</span>
          </label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={64}
            placeholder="例如：国庆旅行活动上线"
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-emerald-400"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            通知正文 <span className="text-xs font-normal text-slate-400">{body.trim().length}/500</span>
          </label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={500}
            rows={5}
            placeholder="输入要广播给全体用户的内容…"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-400"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">
            跳转链接 <span className="text-xs font-normal text-slate-400">（可选，如 /?guide=12）</span>
          </label>
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            maxLength={512}
            placeholder="/"
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-emerald-400"
          />
        </div>

        {error && <div className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-600">{error}</div>}
        {doneCount != null && (
          <div className="rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
            发送成功，已写入 {doneCount} 位用户的通知中心。
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={sending}
            onClick={() => void submit()}
            className="h-10 rounded-lg bg-emerald-600 px-6 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {sending ? '发送中…' : '发送广播'}
          </button>
        </div>
      </div>
    </div>
  );
}
