/**
 * 中国时区（Asia/Shanghai）日期工具。
 *
 * 项目面向国内用户，业务日期（行程出发日、评价时机、广场过滤等）都按「北京时间」的自然日判断。
 * 而 `new Date().toISOString().slice(0, 10)` 返回的是 UTC 日期——在北京时间凌晨 0:00–8:00
 * （UTC 前一天 16:00–24:00）会返回「昨天」，导致：
 *   - 行程「今天出发」被误判为「昨天/已结束」；
 *   - 评价/回忆录等「行程结束后才可」的门控提前/延后 8 小时；
 *   - 约伴广场把「昨天」的旅行仍显示为可加入。
 * 因此所有「自然日」计算统一走这里的 Asia/Shanghai 时区，不使用 toISOString 截取日期。
 */

/** 将 Date 格式化为 Asia/Shanghai 的 YYYY-MM-DD */
export function chinaDateStr(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** 今天的 YYYY-MM-DD（Asia/Shanghai） */
export function chinaTodayStr(): string {
  return chinaDateStr(new Date());
}

/** 相对 from（默认现在）的 days 天后的 YYYY-MM-DD（Asia/Shanghai；days 可为负） */
export function chinaDateAfter(days: number, from: Date = new Date()): string {
  return chinaDateStr(new Date(from.getTime() + days * 86400000));
}

/** 北京时间「今天 00:00:00」对应的 ISO 时间戳（用于「今日」时间范围比较，如短信每日限流） */
export function chinaDayStartIso(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  // 北京时间 00:00 = UTC 前一天 16:00，即 Date.UTC(y, m-1, d) 减 8 小时
  return new Date(Date.UTC(num("year"), num("month") - 1, num("day")) - 8 * 3600 * 1000).toISOString();
}
