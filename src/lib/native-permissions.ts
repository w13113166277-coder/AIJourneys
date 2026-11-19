import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { LocalNotifications } from '@capacitor/local-notifications';

/** 权限状态：granted=已授权 / denied=已拒绝 / prompt=未询问（或权限不可直接查询） */
export type PermState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface PermItem {
  key: 'location' | 'notification' | 'phone';
  name: string;
  desc: string;
  /** 当前授权状态；web / 非原生环境为 'unsupported' */
  state: PermState;
  /** 触发重新授权的动作类型；'none' 表示无直接请求入口（仅展示） */
  action: 'location' | 'notification' | 'none';
}

function toPermState(s: string | undefined): PermState {
  if (s === 'granted') return 'granted';
  if (s === 'denied') return 'denied';
  if (s === 'prompt' || s === 'prompt-with-rationale') return 'prompt';
  return 'prompt';
}

/** 检测当前各权限状态（web 端返回 unsupported） */
export async function checkAppPermissions(): Promise<PermItem[]> {
  const base: PermItem[] = [
    {
      key: 'location',
      name: '位置权限',
      desc: '定位当前位置，推荐附近游玩点、计算公平会合点。',
      state: 'unsupported',
      action: 'location',
    },
    {
      key: 'notification',
      name: '通知权限',
      desc: '群聊新消息提醒、旅行出发提醒（需系统通知授权）。',
      state: 'unsupported',
      action: 'notification',
    },
    {
      key: 'phone',
      name: '手机状态',
      desc: '读取设备网络/状态标识，用于基础运行诊断（系统声明权限，随安装授予，无需手动开启）。',
      state: 'unsupported',
      action: 'none',
    },
  ];

  if (!Capacitor.isNativePlatform()) return base;

  const [loc, notify] = await Promise.allSettled([
    Geolocation.checkPermissions(),
    LocalNotifications.checkPermissions(),
  ]);

  const locState = loc.status === 'fulfilled' ? loc.value.location : undefined;
  const notifyState = notify.status === 'fulfilled' ? notify.value.display : undefined;

  return base.map((item) => {
    if (item.key === 'location') return { ...item, state: toPermState(locState) };
    if (item.key === 'notification') return { ...item, state: toPermState(notifyState) };
    // 手机状态无 Capacitor API 可查询/请求，统一视为已授予（系统声明，无需手动）
    return { ...item, state: 'granted' };
  });
}

/** 重新请求位置权限，返回是否已授权 */
export async function requestLocationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  const res = await Geolocation.requestPermissions({ permissions: ['location'] });
  return res.location === 'granted' || res.coarseLocation === 'granted';
}

/** 重新请求通知权限，返回是否已授权 */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  const res = await LocalNotifications.requestPermissions();
  return res.display === 'granted';
}
