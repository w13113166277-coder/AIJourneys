'use client';

import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';

/**
 * Capacitor 原生环境初始化（远程 URL 模式打包的 App 内生效，纯浏览器访问自动跳过）：
 * - 状态栏：品牌浅色底 + 深色文字，不覆盖 WebView
 * - Android 返回键：优先 history.back（各弹层基于路由/state 的自然回退），无历史时退到首页
 * - 键盘遮挡：全局监听输入聚焦，自动滚动到可见区域（WebView adjustResize + 浏览器双端兜底）
 * - 轻震动反馈：主按钮/提交成功场景的通用触感（捕获阶段监听 data-haptic 元素）
 */
export function CapacitorInit() {
  useEffect(() => {
    const cleanups: Array<() => void> = [];

    /* ---------- 键盘聚焦滚动：输入框不被软键盘遮挡（双端通用兜底） ---------- */
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA' && el.tagName !== 'SELECT')) return;
      // 已接入 visualViewport 收缩的浮层（如全屏群聊）自带可见性保证，跳过滚动兜底避免布局跳动
      if (el.closest('[data-native-vv]')) return;
      // 等键盘弹起、视口收缩后再滚动（iOS ~300ms，Android adjustResize 即时）
      window.setTimeout(() => {
        try {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        } catch {
          /* 忽略滚动异常 */
        }
      }, 320);
    };
    document.addEventListener('focusin', onFocusIn);
    cleanups.push(() => document.removeEventListener('focusin', onFocusIn));

    /* ---------- 视觉视口补偿（键盘弹起时全屏浮层跟随收缩，100dvh 之外的保险） ---------- */
    const vv = window.visualViewport;
    const setKbState = (open: boolean) => {
      document.documentElement.toggleAttribute('data-kb-open', open);
    };
    if (vv) {
      const onVvChange = () => {
        document.documentElement.style.setProperty('--vvh', `${vv.height}px`);
        document.documentElement.style.setProperty('--vvt', `${vv.offsetTop}px`);
        // 键盘弹起判定：可视高度明显小于布局视口（>120px 视为键盘，排除地址栏伸缩）
        setKbState(window.innerHeight - vv.height > 120);
      };
      onVvChange();
      vv.addEventListener('resize', onVvChange);
      vv.addEventListener('scroll', onVvChange);
      // 保险1：部分 Android WebView（微信 X5）键盘收起时 vv resize 不可靠，window resize 兜底
      window.addEventListener('resize', onVvChange);
      // 保险2：输入框失焦（键盘收起）后延迟校正一次，防止视口卡在键盘弹起时的高度
      const onFocusOut = (e: FocusEvent) => {
        const el = e.target as HTMLElement | null;
        if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
        window.setTimeout(onVvChange, 350);
      };
      document.addEventListener('focusout', onFocusOut);
      cleanups.push(() => {
        vv.removeEventListener('resize', onVvChange);
        vv.removeEventListener('scroll', onVvChange);
        window.removeEventListener('resize', onVvChange);
        document.removeEventListener('focusout', onFocusOut);
      });
    }

    /* ---------- 原生环境增强（仅 App 内） ---------- */
    if (Capacitor.isNativePlatform()) {
      void (async () => {
        try {
          const { StatusBar, Style } = await import('@capacitor/status-bar');
          await StatusBar.setStyle({ style: Style.Light });
          if (Capacitor.getPlatform() === 'android') {
            await StatusBar.setBackgroundColor({ color: '#F6FBF7' });
          }
          await StatusBar.setOverlaysWebView({ overlay: false });
        } catch {
          /* 状态栏插件不可用时静默 */
        }
        try {
          const { App } = await import('@capacitor/app');
          const handle = await App.addListener('backButton', () => {
            const layers = (window as unknown as { __historyLayerCount?: number }).__historyLayerCount ?? 0;
            if (layers > 0 || window.history.length > 1) {
              window.history.back();
            } else {
              void App.exitApp();
            }
          });
          cleanups.push(() => void handle.remove());
        } catch {
          /* App 插件不可用时静默 */
        }
      })();
    }

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, []);

  return null;
}
