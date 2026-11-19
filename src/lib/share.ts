/**
 * 分享链接工具（浏览器端使用）
 * 链接形态：https://当前站点/?poi=<poiId>&trip=<tripId>
 * 落地页 page.tsx 解析后自动打开游玩点详情并高亮/滚动到该旅行。
 */
import { Capacitor } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';

export interface TripShareInfo {
  /** 游玩点 id */
  poiId: number;
  /** 旅行 id */
  tripId: number;
}

/** 构造旅行分享链接；SSR 环境返回相对路径 */
export function buildTripShareUrl(info: TripShareInfo): string {
  const qs = `?poi=${info.poiId}&trip=${info.tripId}`;
  if (typeof window === 'undefined') return qs;
  return `${window.location.origin}${window.location.pathname}${qs}`;
}

/** 复制文本到剪贴板，原生走 @capacitor/clipboard，Web 走 Clipboard API + execCommand 兜底 */
export async function copyText(text: string): Promise<boolean> {
  // 原生 App：绕过 WebView 对 navigator.clipboard 的安全上下文（HTTPS）限制
  if (Capacitor.isNativePlatform()) {
    try {
      await Clipboard.write({ string: text });
      return true;
    } catch {
      return false;
    }
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 降级到 execCommand
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** 是否微信内置浏览器（微信内可引导右上角转发） */
export function isWeChatBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /MicroMessenger/i.test(navigator.userAgent);
}

export interface SharePayload {
  title: string;
  text: string;
  url: string;
}

export type ShareResult = 'shared' | 'cancelled' | 'copied' | 'failed';

/**
 * 分享到微信：优先调用系统分享面板（面板中可选微信），
 * 不支持时降级为复制链接；返回结果供调用方决定提示文案。
 */
export async function shareLink(payload: SharePayload): Promise<ShareResult> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(payload);
      return 'shared';
    } catch (e) {
      if ((e as Error | null)?.name === 'AbortError') return 'cancelled';
      // 分享面板出错，继续走复制降级
    }
  }
  // 复制降级：携带完整分享文案（地点/日期/评分等字段）+ 链接，粘贴即所见
  const ok = await copyText(`${payload.text}\n${payload.url}`);
  return ok ? 'copied' : 'failed';
}

/** 按分享结果输出统一提示文案；null 表示无需提示 */
export function shareResultToast(result: ShareResult): string | null {
  if (result === 'copied') {
    return isWeChatBrowser()
      ? '分享内容已复制，粘贴发送给微信好友；或点右上角「···」直接转发本页'
      : '分享内容已复制，去微信粘贴发送给好友吧';
  }
  if (result === 'failed') return '复制失败，请手动复制浏览器地址栏链接';
  return null;
}

let savedDocumentTitle: string | null = null;

/** 打开详情期间将页面标题设为「名称 · AI旅行」（微信转发卡片读取页面 title），传 null 恢复 */
export function applyShareTitle(name: string | null): void {
  if (typeof document === 'undefined') return;
  if (savedDocumentTitle === null) savedDocumentTitle = document.title;
  document.title = name ? `${name} · AI旅行` : savedDocumentTitle;
  if (name === null) savedDocumentTitle = null;
}
