'use client';

import { useEffect, useState, type ComponentType } from 'react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { MapPin, Bell, Smartphone, ShieldCheck, ShieldAlert, Loader2 } from 'lucide-react';
import {
  checkAppPermissions,
  requestLocationPermission,
  requestNotificationPermission,
  type PermItem,
  type PermState,
} from '@/lib/native-permissions';
import { toast } from 'sonner';

const ICON: Record<PermItem['key'], ComponentType<{ className?: string }>> = {
  location: MapPin,
  notification: Bell,
  phone: Smartphone,
};

function StatusBadge({ state }: { state: PermState }) {
  if (state === 'granted') {
    return <span className="inline-flex items-center gap-1 rounded-full bg-mint/12 px-2 py-0.5 text-[11px] font-semibold text-mint-deep"><ShieldCheck className="h-3 w-3" />已授权</span>;
  }
  if (state === 'denied') {
    return <span className="inline-flex items-center gap-1 rounded-full bg-coral/12 px-2 py-0.5 text-[11px] font-semibold text-coral"><ShieldAlert className="h-3 w-3" />已拒绝</span>;
  }
  if (state === 'unsupported') {
    return <span className="inline-flex items-center gap-1 rounded-full bg-sun/15 px-2 py-0.5 text-[11px] font-semibold text-[#92600A]">浏览器环境</span>;
  }
  return <span className="inline-flex items-center gap-1 rounded-full bg-sun/15 px-2 py-0.5 text-[11px] font-semibold text-[#92600A]">待授权</span>;
}

interface PermissionSheetProps {
  open: boolean;
  onClose: () => void;
}

/**
 * 权限说明页：告知用户完整运行所需的系统权限、各自作用，
 * 并检测当前授权状态，未授权项提供「重新授权」按钮。
 */
export function PermissionSheet({ open, onClose }: PermissionSheetProps) {
  const [items, setItems] = useState<PermItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<PermItem['key'] | null>(null);

  const refresh = async (): Promise<void> => {
    setLoading(true);
    try {
      setItems(await checkAppPermissions());
    } catch {
      // 静默
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void refresh();
  }, [open]);

  async function handleAction(item: PermItem): Promise<void> {
    setBusy(item.key);
    try {
      if (item.action === 'location') {
        const ok = await requestLocationPermission();
        toast[ok ? 'success' : 'error'](ok ? '位置权限已开启' : '位置权限未开启，请到系统设置允许');
      } else if (item.action === 'notification') {
        const ok = await requestNotificationPermission();
        toast[ok ? 'success' : 'error'](ok ? '通知权限已开启' : '通知权限未开启，请到系统设置允许');
      }
    } catch {
      toast.error('操作失败，请稍后重试');
    } finally {
      setBusy(null);
      void refresh();
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="权限说明" size="auto">
      <div className="flex-1 overflow-y-auto px-5 pb-6">
        <p className="mb-4 rounded-2xl bg-mint/8 px-4 py-3 text-[12px] leading-relaxed text-ink">
          为完整运行本程序的全部功能，需要获取以下手机权限。各权限用途如下，未授权的权限可点击「去授权」重新获取。
        </p>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-ink-soft">
            <Loader2 className="h-4 w-4 animate-spin" /> 检测权限中…
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const Icon = ICON[item.key];
              const needAction = item.state !== 'granted' && item.state !== 'unsupported';
              return (
                <div key={item.key} className="rounded-2xl border border-ink/[0.06] bg-white p-3.5 shadow-sm shadow-ink/[0.04]">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-mint/10 text-mint-deep">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-bold text-ink">{item.name}</span>
                        <StatusBadge state={item.state} />
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">{item.desc}</p>
                    </div>
                  </div>
                  {needAction && item.action !== 'none' && (
                    <button
                      type="button"
                      onClick={() => void handleAction(item)}
                      disabled={busy !== null}
                      className="tap-highlight-none mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-mint text-[12px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
                    >
                      {busy === item.key ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      )}
                      去授权
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
