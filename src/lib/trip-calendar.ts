/**
 * 旅行日历文件（.ics）导出：把行程写入手机/电脑系统日历
 * 含集合时间、集合地点、人数、预算、备注与分享链接；纯前端 Blob 下载，无第三方依赖。
 * 遵循 RFC 5545（UTC 时间 / 全天事件 / 文本转义 / 75 字节折行 / 提前提醒）。
 */
import { buildTripShareUrl } from "./share";
import { formatDateCN, formatGatherTime } from "./geo";

export interface TripCalendarInfo {
  tripId: number;
  poiId: number;
  poiName: string;
  city?: string | null;
  /** YYYY-MM-DD */
  departDate: string;
  gatherPlace?: string | null;
  /** ISO 字符串 */
  gatherAt?: string | null;
  maxPeople: number;
  participantCount: number;
  creatorName?: string | null;
  budget?: number | null;
  note?: string | null;
}

/** ICS 文本转义：反斜杠 / 分号 / 逗号 / 换行 */
function esc(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Date → ICS UTC 时间戳 YYYYMMDDTHHMMSSZ */
function toIcsUtc(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** YYYY-MM-DD → YYYYMMDD（全天事件用） */
function toDateOnly(dateStr: string): string {
  return dateStr.slice(0, 10).replace(/-/g, "");
}

/** 按 75 字节折行（RFC 5545），续行以单个空格开头 */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = encoder.encode(ch).length;
    if (bytes + b > 73) {
      out.push(cur);
      cur = ` ${ch}`;
      bytes = 1 + b;
    } else {
      cur += ch;
      bytes += b;
    }
  }
  out.push(cur);
  return out.join("\r\n");
}

/** 生成并下载旅行 .ics 日历文件 */
export function downloadTripIcs(info: TripCalendarInfo): void {
  const url = buildTripShareUrl({ poiId: info.poiId, tripId: info.tripId });
  const start = info.gatherAt ? new Date(info.gatherAt) : null;
  const validStart = start && !Number.isNaN(start.getTime()) ? start : null;

  const dt: string[] = [];
  const alarm: string[] = [];
  if (validStart) {
    const end = new Date(validStart.getTime() + 2 * 60 * 60 * 1000);
    dt.push(`DTSTART:${toIcsUtc(validStart)}`, `DTEND:${toIcsUtc(end)}`);
    alarm.push(
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:旅行集合提醒",
      "TRIGGER:-PT2H",
      "END:VALARM",
    );
  } else {
    const day = toDateOnly(info.departDate);
    const next = new Date(`${info.departDate.slice(0, 10)}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    dt.push(`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${toIcsUtc(next).slice(0, 8)}`);
    alarm.push(
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:旅行出发提醒",
      "TRIGGER;RELATED=START:-P1D",
      "END:VALARM",
    );
  }

  const descParts = [
    `约伴出行 · AI旅行`,
    `地点：${info.poiName}${info.city ? `（${info.city}）` : ""}`,
    `出发日期：${formatDateCN(info.departDate)}`,
  ];
  if (info.gatherPlace) descParts.push(`集合地点：${info.gatherPlace}`);
  if (info.gatherAt) descParts.push(`集合时间：${formatGatherTime(info.gatherAt)}`);
  descParts.push(`同行人数：${info.participantCount}/${info.maxPeople} 人`);
  if (info.creatorName) descParts.push(`发起人：${info.creatorName}`);
  if (info.budget) descParts.push(`预算：¥${info.budget}/人`);
  if (info.note) descParts.push(`备注：${info.note}`);
  descParts.push(`行程链接：${url}`);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AI旅行//约伴出行//CN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:aitravel-trip-${info.tripId}@ai-travel`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    ...dt,
    `SUMMARY:${esc(`约伴：${info.poiName}`)}`,
    `LOCATION:${esc(info.gatherPlace || info.poiName)}`,
    `DESCRIPTION:${esc(descParts.join("\n"))}`,
    `URL:${url}`,
    ...alarm,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  const content = `${lines.map(fold).join("\r\n")}\r\n`;
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = `${info.poiName}-旅行日历.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}