/**
 * 分页参数安全解析（服务端/客户端共用）
 * - 非数字（"abc"、NaN）、Infinity、null/undefined/空串 → 回退 fallback
 * - 小于下限（0 或负数）→ 收敛到下限
 * - 超过上限 → 收敛到上限
 * 避免 `pageSize=0/-1/abc` 导致 range 计算异常、响应里回显非法 page_size、前端分页器出现 Infinity/NaN。
 */

const EMPTY = (v: unknown): boolean => v === null || v === undefined || v === '';

/** 页码：默认 1，最小 1，最大 100 万 */
export function clampPage(value: unknown, fallback = 1, max = 1_000_000): number {
  if (EMPTY(value)) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.floor(n);
  return i < 1 ? 1 : Math.min(i, max);
}

/** 每页条数：默认 10，最小 1，最大 100 */
export function clampPageSize(value: unknown, fallback = 10, max = 100): number {
  if (EMPTY(value)) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.floor(n);
  return i < 1 ? 1 : Math.min(i, max);
}
