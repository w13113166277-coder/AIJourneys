import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Badge } from "@capawesome/capacitor-badge";

const CHANNEL_ID = "chat-messages";
const CHANNEL_NAME = "群聊消息";
const CHANNEL_DESC = "旅行群聊新消息提醒（提示音 / 悬浮 / 锁屏）";

let channelReady = false;

/** 初始化通知渠道 + 权限（原生 App；Web 为 no-op） */
export async function initChatNotifications(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    if (!channelReady) {
      await LocalNotifications.createChannel({
        id: CHANNEL_ID,
        name: CHANNEL_NAME,
        description: CHANNEL_DESC,
        importance: 5, // HIGH → 悬浮通知 + 提示音
        visibility: 1, // PUBLIC → 锁屏可见（不隐藏内容）
        lights: true,
        vibration: true,
      });
      channelReady = true;
    }
    await LocalNotifications.requestPermissions();
  } catch {
    // 权限被拒 / 渠道已存在时静默，不打断轮询
  }
}

export interface ChatNotice {
  title: string;
  body: string;
}

/** 弹出一条或多条新消息通知（原生，最多 3 条防刷屏） */
export async function notifyNewMessages(notices: ChatNotice[]): Promise<void> {
  if (!Capacitor.isNativePlatform() || notices.length === 0) return;
  try {
    await initChatNotifications();
    const base = Date.now() % 2_000_000_000;
    await LocalNotifications.schedule({
      notifications: notices.slice(0, 3).map((n, i) => ({
        id: base + i,
        title: n.title,
        body: n.body,
        channelId: CHANNEL_ID,
        smallIcon: "ic_stat_chat",
      })),
    });
  } catch {
    // 静默
  }
}

/** 更新桌面角标（原生；Web 为 no-op） */
export async function setBadgeCount(count: number): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    if (count <= 0) await Badge.clear();
    else await Badge.set({ count });
  } catch {
    // 静默
  }
}
