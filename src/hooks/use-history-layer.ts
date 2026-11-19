'use client';

import { useEffect, useRef } from 'react';

/**
 * 把一个「覆盖层」（全屏页 / 抽屉 / Tab 视图）接入浏览器历史栈：
 * - 打开时 pushState，系统返回键 / iOS 边缘侧滑 / Android 物理返回键 触发 popstate 自动关闭；
 * - 代码主动关闭时自动消费掉自己 push 的历史条目；
 * - 多层叠放时通过 history.state.layerId 精确识别被弹出的是哪一层。
 *
 * Next.js App Router 兼容：Next 对「非 Next 写入的历史条目」（state 缺 __NA）的 popstate
 * 会直接整页 reload。这里在模块导入期注册 popstate 监听（早于 Next Router 的 effect），
 * 对历史层条目 stopImmediatePropagation 拦截后再分发给各层处理器，避免整页刷新。
 */
let layerSeq = 0;

interface LayerHistoryState {
  historyLayer?: boolean;
  layerId?: number;
}

interface LayerRegistry {
  handlers: Set<() => void>;
  /** 正被程序化 back 消费的孤儿条目 id：popstate 落到这些条目时不触发任何层关闭 */
  pendingBack: Set<number>;
}

interface LayerWindow extends Window {
  __historyLayerCount?: number;
  __historyLayerRegistry?: LayerRegistry;
}

function ensureDispatcher(w: LayerWindow): LayerRegistry {
  let reg = w.__historyLayerRegistry;
  if (!reg) {
    reg = { handlers: new Set(), pendingBack: new Set() };
    w.__historyLayerRegistry = reg;
    window.addEventListener('popstate', (e) => {
      const state = window.history.state as LayerHistoryState | null;
      const isLayer = Boolean(state?.historyLayer);
      // 历史层条目：阻断 Next 的 reload/restore；非历史层条目放行给 Next 路由
      if (isLayer) e.stopImmediatePropagation();
      const topId = isLayer ? (state?.layerId ?? 0) : 0;
      const registry = w.__historyLayerRegistry;
      if (!registry) return;
      if (isLayer && registry.pendingBack.has(topId)) {
        // 主动关闭排队的 back 落到孤儿条目（StrictMode 重挂载 / 同批次关 A 开 B）：静默消费
        registry.pendingBack.delete(topId);
        return;
      }
      for (const handler of [...registry.handlers]) handler();
    });
  }
  return reg;
}

// 导入期即注册（早于 Next Router effect 的 popstate 监听），保证拦截先于 Next 的 reload 判定
if (typeof window !== 'undefined') {
  ensureDispatcher(window as LayerWindow);
}

export function useHistoryLayer(open: boolean | number | string | null | undefined, onClose: () => void): void {
  const aliveRef = useRef(false);
  const idRef = useRef<number>(0);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  const isOpen = Boolean(open);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const w = window as LayerWindow;
    const reg = ensureDispatcher(w);
    layerSeq += 1;
    idRef.current = layerSeq;
    aliveRef.current = true;
    window.history.pushState({ historyLayer: true, layerId: idRef.current }, '');
    w.__historyLayerCount = (w.__historyLayerCount ?? 0) + 1;

    const onPop = (): void => {
      const state = window.history.state as LayerHistoryState | null;
      const topId = state && state.historyLayer ? (state.layerId ?? 0) : 0;
      // 栈顶层 id ≥ 自己 ⇒ 自己的条目仍在栈中（被弹出的是更上层），忽略
      if (topId >= idRef.current) return;
      if (aliveRef.current) {
        aliveRef.current = false;
        w.__historyLayerCount = Math.max(0, (w.__historyLayerCount ?? 1) - 1);
        closeRef.current();
      }
    };
    reg.handlers.add(onPop);
    return () => {
      reg.handlers.delete(onPop);
      if (aliveRef.current) {
        aliveRef.current = false;
        w.__historyLayerCount = Math.max(0, (w.__historyLayerCount ?? 1) - 1);
        // 主动关闭：只有栈顶确实是自己时才回退一格，避免吞掉别的层
        const state = window.history.state as LayerHistoryState | null;
        if (state?.historyLayer && state.layerId === idRef.current) {
          reg.pendingBack.add(idRef.current);
          window.history.back();
        }
      }
    };
    // 仅按打开/关闭挂载，onClose 引用变化不重跑
  }, [isOpen]);
}