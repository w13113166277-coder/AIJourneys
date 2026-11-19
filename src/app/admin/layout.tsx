import type { Metadata } from 'next';
import { AdminShell } from './admin-shell';

export const metadata: Metadata = {
  title: '管理后台 · AI旅行',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-100">
      <ShellGate>{children}</ShellGate>
    </div>
  );
}

/** 登录页不套后台外壳，其余页面由 AdminShell 做会话校验 */
function ShellGate({ children }: { children: React.ReactNode }) {
  // 路径判断下沉到 AdminShell 内部（客户端），这里统一包裹：
  // AdminShell 对 /admin/login 直接透传 children
  return <AdminShell>{children}</AdminShell>;
}
