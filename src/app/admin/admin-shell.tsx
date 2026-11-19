'use client';

import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';

const NAV = [
  { href: '/admin', label: '数据概览', icon: '📊', exact: true },
  { href: '/admin/pois', label: '游玩点', icon: '📍', exact: false },
  { href: '/admin/guides', label: '攻略管理', icon: '📝', exact: false },
  { href: '/admin/comments', label: '评论管理', icon: '💬', exact: false },
  { href: '/admin/trips', label: '旅行管理', icon: '🧭', exact: false },
  { href: '/admin/users', label: '用户管理', icon: '👥', exact: false },
  { href: '/admin/broadcast', label: '通知广播', icon: '📣', exact: false },
  { href: '/admin/settings', label: '系统配置', icon: '⚙️', exact: false },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [username, setUsername] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const isLoginPage = pathname === '/admin/login';

  useEffect(() => {
    if (isLoginPage) {
      setReady(true);
      return;
    }
    let alive = true;
    fetch('/admin/api/auth/me')
      .then(async (r) => {
        if (!alive) return;
        if (r.ok) {
          const data = (await r.json()) as { admin: { username: string } };
          setUsername(data.admin.username);
          setReady(true);
        } else {
          router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
        }
      })
      .catch(() => {
        if (alive) router.replace('/admin/login');
      });
    return () => {
      alive = false;
    };
  }, [pathname, router, isLoginPage]);

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-emerald-200 border-t-emerald-500" />
          <span className="text-sm">正在加载后台…</span>
        </div>
      </div>
    );
  }

  async function handleLogout(): Promise<void> {
    await fetch('/admin/api/auth/logout', { method: 'POST' });
    router.replace('/admin/login');
  }

  const isActive = (item: (typeof NAV)[number]): boolean =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800">
      {/* 移动端顶栏 */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <span className="flex items-center gap-2 font-bold text-emerald-600">
          <span>✨</span> AI旅行 · 管理后台
        </span>
        <button
          onClick={() => setMenuOpen((v) => !v)}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
        >
          菜单
        </button>
      </header>

      <div className="flex w-full">
        {/* 侧边栏 */}
        <aside
          className={`${
            menuOpen ? 'block' : 'hidden'
          } fixed inset-x-0 top-[52px] z-20 border-b border-slate-200 bg-white p-3 lg:static lg:top-0 lg:block lg:h-screen lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r`}
        >
          <div className="hidden items-center gap-2 px-2 py-5 text-lg font-bold text-emerald-600 lg:flex">
            <span>✨</span> AI旅行
          </div>
          <nav className="flex flex-col gap-1">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive(item)
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="text-base">{item.icon}</span>
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="px-3 pb-2 text-xs text-slate-400">当前账号</div>
            <div className="flex items-center justify-between px-3">
              <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-xs text-emerald-700">
                  {username.slice(0, 1).toUpperCase()}
                </span>
                {username}
              </span>
            </div>
            <button
              onClick={handleLogout}
              className="mt-2 w-full rounded-xl px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-50 hover:text-rose-600"
            >
              退出登录
            </button>
            <Link
              href="/"
              target="_blank"
              className="block rounded-xl px-3 py-2 text-sm text-slate-500 hover:bg-slate-50"
            >
              打开用户端 ↗
            </Link>
          </div>
        </aside>

        {/* 内容区 */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
