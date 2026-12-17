'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FlaskConical, Loader2 } from 'lucide-react';

function LoginForm(): React.ReactElement {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next') || '/admin';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // 开发模式一键登录（SIMULATE_LOGIN 控制，非生产默认开启）
  const [devMode, setDevMode] = useState(false);
  const [devLoading, setDevLoading] = useState(false);

  useEffect(() => {
    fetch('/admin/api/auth/config')
      .then((r) => r.json())
      .then((d: { dev_login?: boolean }) => setDevMode(Boolean(d.dev_login)))
      .catch(() => setDevMode(false));
  }, []);

  function goNext(): void {
    router.replace(next.startsWith('/admin') ? next : '/admin');
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/admin/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || '登录失败');
        setLoading(false);
        return;
      }
      goNext();
    } catch {
      setError('网络异常，请稍后重试');
      setLoading(false);
    }
  }

  async function handleDevLogin(): Promise<void> {
    setError('');
    setDevLoading(true);
    try {
      const res = await fetch('/admin/api/auth/dev-login', { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || '开发登录失败');
        setDevLoading(false);
        return;
      }
      goNext();
    } catch {
      setError('网络异常，请稍后重试');
      setDevLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-teal-50 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mb-3 text-5xl">🧭</div>
          <h1 className="text-2xl font-bold text-slate-900">AI旅行 · 管理后台</h1>
          <p className="mt-2 text-sm text-slate-500">智能推荐与约伴出行运营平台</p>
        </div>

        {devMode && (
          <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
              <FlaskConical className="h-4 w-4" />
              开发测试模式
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-amber-700">
              当前已开启模拟登录（SIMULATE_LOGIN），可免密一键进入后台；生产部署设置
              <span className="font-mono"> SIMULATE_LOGIN=false </span>
              即关闭。
            </p>
            <button
              type="button"
              onClick={handleDevLogin}
              disabled={devLoading}
              className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-semibold text-white transition hover:bg-amber-600 disabled:opacity-60"
            >
              {devLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              一键免密登录（开发模式）
            </button>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-emerald-900/5"
        >
          <label className="mb-1 block text-sm font-medium text-slate-700">管理员账号</label>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            placeholder="请输入账号"
            className="mb-4 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
          />
          <label className="mb-1 block text-sm font-medium text-slate-700">密码</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            placeholder="请输入密码"
            className="mb-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
          />

          {error && (
            <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>
          )}

          <button
            type="submit"
            disabled={loading || !username || !password}
            className="mt-2 h-11 w-full rounded-xl bg-emerald-500 text-sm font-semibold text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? '登录中…' : '账号密码登录'}
          </button>

          <p className="mt-4 text-center text-xs leading-relaxed text-slate-400">
            管理员账号与初始密码由部署环境 ADMIN_USERNAME / ADMIN_PASSWORD 配置
            <br />
            未配置 ADMIN_PASSWORD 时，首次启动会生成随机密码并仅在服务端日志打印一次
          </p>
        </form>

        <p className="mt-6 text-center text-xs text-slate-400">
          仅限授权管理人员访问，所有操作受保护
        </p>
      </div>
    </div>
  );
}

export default function AdminLoginPage(): React.ReactElement {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
