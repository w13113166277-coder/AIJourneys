import type { Metadata, Viewport } from 'next';
import { CapacitorInit } from '@/components/native/capacitor-init';
import { EdgeSwipeBack } from '@/components/native/edge-swipe-back';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI旅行 · 智能推荐，约伴出发',
  description:
    'AI 为你发现身边值得去的地方：智能推荐游玩点、一键生成旅行攻略、发起或加入同行旅行。约上搭子，说走就走！',
  keywords: ['AI旅行', '智能推荐', '旅行攻略', '约伴出游', '周边游', '搭子'],
  applicationName: 'AI旅行',
  appleWebApp: {
    capable: true,
    title: 'AI旅行',
    statusBarStyle: 'default',
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  // Chrome 108+：键盘弹出时收缩视觉视口（配合 Android adjustResize）
  interactiveWidget: 'resizes-content',
  themeColor: '#10B981',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">
        <CapacitorInit />
        <EdgeSwipeBack />
        {children}
      </body>
    </html>
  );
}
