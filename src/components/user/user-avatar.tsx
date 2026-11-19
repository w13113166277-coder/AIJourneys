'use client';

import { cn } from '@/lib/utils';

interface UserAvatarProps {
  name: string;
  url: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLS = {
  sm: 'h-6 w-6 text-[10px]',
  md: 'h-8 w-8 text-xs',
  lg: 'h-11 w-11 text-base',
} as const;

/** 用户头像：有微信头像用头像，否则昵称首字薄荷渐变圆 */
export function UserAvatar({ name, url, size = 'md', className }: UserAvatarProps) {
  const cls = cn('shrink-0 overflow-hidden rounded-full', SIZE_CLS[size], className);
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={name} className={cn(cls, 'object-cover')} referrerPolicy="no-referrer" />;
  }
  return (
    <span className={cn(cls, 'flex items-center justify-center bg-gradient-to-br from-mint to-mint-deep font-bold text-white')}>
      {(name.trim()[0] ?? '友').toUpperCase()}
    </span>
  );
}
