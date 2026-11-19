/**
 * 攻略长图导出（Canvas 前端渲染 Markdown → 动态高度 PNG 下载）
 * 不依赖 html2canvas（其无法解析 Tailwind 4 的 oklch 颜色）：自绘排版，品牌薄荷渐变头 + 白色正文卡 + 链接页脚。
 * 支持各级标题、无序与有序列表、加粗、段落、分隔线；先测量布局再按实际高度绘制。
 */
import { formatDateCN } from "./geo";
import { saveBlobToDevice } from "./native-save";

export interface GuidePosterInfo {
  id: number;
  title: string;
  content: string;
  poiName?: string | null;
  poiCity?: string | null;
  days: number;
  budget?: number | null;
  score: number;
  authorName?: string | null;
  createdAt?: string | null;
}

const FONT = "'Noto Sans SC', sans-serif";
const W = 750;
const PAD = 48;
const CARD_W = W - PAD * 2;
const BODY_X = PAD + 36;
const BODY_W = CARD_W - 72;
const MAX_H = 16000; // 低于 WebView 常见 canvas 尺寸上限（16384），避免 toBlob 失败

type Seg = { text: string; bold: boolean };
type Line = Seg[];
type Block =
  | { type: "h"; level: number; text: string }
  | { type: "li"; text: string }
  | { type: "p"; text: string }
  | { type: "hr" };

type LayoutItem = {
  type: "h2" | "h3" | "li" | "p" | "hr";
  lines: Line[];
  y: number;
  lineHeight: number;
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 行内解析：**加粗** 分段；剥离链接/反引号/斜体标记 */
function parseInline(text: string): Seg[] {
  const cleaned = text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    // 去掉 *斜体* 标记（仅单 *，不影响 **加粗**）；不用后行断言，兼容旧 WebView
    .replace(/\*([^*]+)\*(?![*])/g, "$1");
  return cleaned
    .split("**")
    .map((t, i) => ({ text: t, bold: i % 2 === 1 }))
    .filter((s) => s.text.length > 0);
}

/** 把 Markdown 正文切成块 */
function parseBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = (): void => {
    if (para.length) {
      blocks.push({ type: "p", text: para.join(" ") });
      para = [];
    }
  };
  for (const raw of content.split("\n")) {
    const t = raw.trim();
    if (!t) {
      flush();
      continue;
    }
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flush();
      blocks.push({ type: "h", level: h[1].length, text: h[2] });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      flush();
      blocks.push({ type: "hr" });
      continue;
    }
    const li = t.match(/^(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (li) {
      flush();
      blocks.push({ type: "li", text: li[1] });
      continue;
    }
    para.push(t);
  }
  flush();
  return blocks;
}

/** 富文本自动换行：返回若干行，每行是带粗体标记的片段。
 *  以「词」为换行单位：CJK 逐字、连续 ASCII/数字（含 ¥ 等符号）整体不拆，避免 ¥300 被折成两行。 */
function wrapSegments(
  ctx: CanvasRenderingContext2D,
  segs: Seg[],
  maxWidth: number,
  normalFont: string,
  boldFont: string,
): Line[] {
  const lines: Line[] = [];
  let cur: Line = [];
  let width = 0;
  const pushToken = (text: string, bold: boolean): void => {
    ctx.font = bold ? boldFont : normalFont;
    const w = ctx.measureText(text).width;
    if (width + w > maxWidth && cur.length > 0) {
      lines.push(cur);
      cur = [];
      width = 0;
    }
    const last = cur[cur.length - 1];
    if (last && last.bold === bold) last.text += text;
    else cur.push({ text, bold });
    width += w;
  };
  for (const seg of segs) {
    let run = "";
    const flushRun = (): void => {
      if (!run) return;
      ctx.font = seg.bold ? boldFont : normalFont;
      if (ctx.measureText(run).width > maxWidth) {
        for (const ch of run) pushToken(ch, seg.bold);
      } else {
        pushToken(run, seg.bold);
      }
      run = "";
    };
    for (const ch of seg.text) {
      if ((ch.codePointAt(0) ?? 0) >= 0x2e80) {
        flushRun();
        pushToken(ch, seg.bold);
      } else {
        run += ch;
      }
    }
    flushRun();
  }
  if (cur.length > 0) lines.push(cur);
  return lines.length ? lines : [[{ text: "", bold: false }]];
}

/** 绘制一行富文本，返回行尾 x */
function drawRichLine(
  ctx: CanvasRenderingContext2D,
  line: Line,
  x: number,
  y: number,
  normalFont: string,
  boldFont: string,
): void {
  let cx = x;
  for (const seg of line) {
    ctx.font = seg.bold ? boldFont : normalFont;
    ctx.fillText(seg.text, cx, y);
    cx += ctx.measureText(seg.text).width;
  }
}

/** 生成并下载攻略长图 PNG */
export async function downloadGuidePoster(info: GuidePosterInfo): Promise<string> {
  const metaText = [
    `📍 ${info.poiName ?? "自定义攻略"}${info.poiCity ? `（${info.poiCity}）` : ""}`,
    `📅 ${info.days} 天`,
    info.budget ? `💰 预算 ¥${info.budget}` : "",
    `⭐ ${info.score} 分`,
  ]
    .filter(Boolean)
    .join("  ·  ");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return renderPoster({
    title: info.title,
    content: info.content,
    metaText,
    brandLabel: "AI旅行 · 游玩攻略",
    authorName: info.authorName,
    createdAt: info.createdAt,
    footerLabel: "AI旅行 · 复制链接查看完整攻略",
    footerLink: `${origin}/?guide=${info.id}`,
    filename: `${info.poiName ?? "攻略"}-攻略长图.png`,
  });
}

export interface TripMemoryPosterInfo {
  tripId: number;
  poiId: number;
  title: string;
  content: string;
  poiName: string;
  poiCity?: string | null;
  departDate: string;
  participantCount: number;
  perPerson?: number | null;
  authorName?: string | null;
}

/** 旅行回忆录长图（复用攻略长图绘制，元信息/页脚换成回忆录口径） */
export async function downloadTripMemoryPoster(info: TripMemoryPosterInfo): Promise<string> {
  const metaText = [
    `📍 ${info.poiName}${info.poiCity ? `（${info.poiCity}）` : ""}`,
    `📅 ${info.departDate} 出发`,
    `👥 ${info.participantCount} 人同行`,
    info.perPerson ? `💰 人均 ¥${info.perPerson}` : "",
  ]
    .filter(Boolean)
    .join("  ·  ");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return renderPoster({
    title: info.title,
    content: info.content,
    metaText,
    brandLabel: "AI旅行 · 旅行回忆录",
    authorName: info.authorName,
    createdAt: null,
    footerLabel: "AI旅行 · 把这段旅程珍藏",
    footerLink: `${origin}/?poi=${info.poiId}&trip=${info.tripId}`,
    filename: `${info.poiName}-旅行回忆录.png`,
  });
}

interface PosterRenderOptions {
  title: string;
  content: string;
  metaText: string;
  brandLabel: string;
  authorName?: string | null;
  createdAt?: string | null;
  footerLabel: string;
  footerLink: string;
  filename: string;
}

async function renderPoster(info: PosterRenderOptions): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = 1000;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前环境不支持长图生成");

  const titleFont = `bold 44px ${FONT}`;
  const metaFont = `26px ${FONT}`;
  const h2Normal = `34px ${FONT}`;
  const h2Bold = `bold 34px ${FONT}`;
  const h3Normal = `30px ${FONT}`;
  const h3Bold = `bold 30px ${FONT}`;
  const bodyNormal = `28px ${FONT}`;
  const bodyBold = `bold 28px ${FONT}`;

  // 正文块（跳过首个一级标题，头部已展示标题）
  const blocks = parseBlocks(info.content);
  if (blocks[0]?.type === "h" && blocks[0].level === 1) blocks.shift();

  // ===== 测量头部高度 =====
  ctx.font = titleFont;
  const titleLines = wrapSegments(ctx, [{ text: info.title, bold: true }], CARD_W, titleFont, titleFont);
  const titleBottom = 150 + (Math.min(titleLines.length, 3) - 1) * 58;
  ctx.font = metaFont;
  const metaLines = wrapSegments(ctx, [{ text: info.metaText, bold: false }], CARD_W, metaFont, metaFont);
  const metaBottom = titleBottom + 52 + (Math.min(metaLines.length, 2) - 1) * 38;
  const hasAuthor = Boolean(info.authorName);
  const authorBaseline = metaBottom + (hasAuthor ? 42 : 0);
  const headerH = authorBaseline + 40;

  // ===== 测量正文布局 =====
  const cardTop = headerH + 28;
  const layout: LayoutItem[] = [];
  let cursor = cardTop + 44;
  let first = true;
  for (const b of blocks) {
    if (cursor > MAX_H - 600) break;
    if (b.type === "hr") {
      cursor += 16;
      layout.push({ type: "hr", lines: [], y: cursor, lineHeight: 0 });
      cursor += 20;
      first = false;
      continue;
    }
    if (b.type === "h") {
      const isH2 = b.level <= 2;
      const normal = isH2 ? h2Normal : h3Normal;
      const bold = isH2 ? h2Bold : h3Bold;
      const lh = isH2 ? 48 : 44;
      cursor += first ? 0 : isH2 ? 26 : 18;
      ctx.font = bold;
      const lines = wrapSegments(ctx, parseInline(b.text), BODY_W, normal, bold);
      layout.push({ type: isH2 ? "h2" : "h3", lines, y: cursor, lineHeight: lh });
      cursor += lines.length * lh + (isH2 ? 14 : 10);
      first = false;
      continue;
    }
    if (b.type === "li") {
      cursor += 6;
      const lines = wrapSegments(ctx, parseInline(b.text), BODY_W - 26, bodyNormal, bodyBold);
      layout.push({ type: "li", lines, y: cursor, lineHeight: 42 });
      cursor += lines.length * 42 + 6;
      first = false;
      continue;
    }
    cursor += 8;
    const lines = wrapSegments(ctx, parseInline(b.text), BODY_W, bodyNormal, bodyBold);
    layout.push({ type: "p", lines, y: cursor, lineHeight: 42 });
    cursor += lines.length * 42 + 8;
    first = false;
  }
  const cardBottom = cursor + 36;

  // ===== 测量页脚 =====
  const footerTop = cardBottom + 36;
  const link = info.footerLink;
  const linkFont = `24px ${FONT}`;
  ctx.font = linkFont;
  const linkLines = wrapSegments(ctx, [{ text: link, bold: false }], CARD_W, linkFont, linkFont);
  const totalH = Math.min(MAX_H, footerTop + 36 + Math.min(linkLines.length, 2) * 34 + 56);

  // ===== 绘制 =====
  canvas.height = totalH;
  ctx.textBaseline = "alphabetic";

  // 背景
  ctx.fillStyle = "#F6FBF7";
  ctx.fillRect(0, 0, W, totalH);

  // 头部渐变（圆角底）
  const bg = ctx.createLinearGradient(0, 0, W, headerH);
  bg.addColorStop(0, "#5EC4A0");
  bg.addColorStop(1, "#3BA87F");
  ctx.fillStyle = bg;
  roundRect(ctx, 0, -40, W, headerH + 40, 40);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.beginPath();
  ctx.arc(660, 90, 150, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(70, headerH - 30, 120, 0, Math.PI * 2);
  ctx.fill();

  // 品牌
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillText(info.brandLabel, PAD, 78);

  // 标题
  ctx.fillStyle = "#ffffff";
  titleLines.slice(0, 3).forEach((line, i) => drawRichLine(ctx, line, PAD, 150 + i * 58, titleFont, titleFont));

  // 元信息
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  metaLines.slice(0, 2).forEach((line, i) =>
    drawRichLine(ctx, line, PAD, titleBottom + 52 + i * 38, metaFont, metaFont),
  );

  // 作者
  if (hasAuthor) {
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.font = `24px ${FONT}`;
    const datePart = info.createdAt ? ` · ${formatDateCN(info.createdAt.slice(0, 10))}` : "";
    ctx.fillText(`by ${info.authorName}${datePart}`, PAD, authorBaseline);
  }

  // 正文白卡
  ctx.save();
  ctx.shadowColor = "rgba(26,43,38,0.08)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, PAD, cardTop, CARD_W, cardBottom - cardTop, 28);
  ctx.fill();
  ctx.restore();

  // 正文块
  for (const item of layout) {
    if (item.type === "hr") {
      ctx.strokeStyle = "#eef2f0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(BODY_X, item.y);
      ctx.lineTo(BODY_X + BODY_W, item.y);
      ctx.stroke();
      continue;
    }
    if (item.type === "h2") {
      ctx.fillStyle = "#3BA87F";
      roundRect(ctx, PAD + 18, item.y - 30, 6, 34, 3);
      ctx.fill();
      ctx.fillStyle = "#2E9E77";
      item.lines.forEach((line, i) => drawRichLine(ctx, line, BODY_X, item.y + i * item.lineHeight, h2Normal, h2Bold));
      continue;
    }
    if (item.type === "h3") {
      ctx.fillStyle = "#1a2b26";
      item.lines.forEach((line, i) => drawRichLine(ctx, line, BODY_X, item.y + i * item.lineHeight, h3Normal, h3Bold));
      continue;
    }
    if (item.type === "li") {
      ctx.fillStyle = "#3BA87F";
      ctx.font = bodyBold;
      ctx.fillText("•", BODY_X, item.y);
      ctx.fillStyle = "#33463f";
      item.lines.forEach((line, i) =>
        drawRichLine(ctx, line, BODY_X + 26, item.y + i * item.lineHeight, bodyNormal, bodyBold),
      );
      continue;
    }
    ctx.fillStyle = "#33463f";
    item.lines.forEach((line, i) => drawRichLine(ctx, line, BODY_X, item.y + i * item.lineHeight, bodyNormal, bodyBold));
  }

  // 页脚
  ctx.fillStyle = "#2E9E77";
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillText(info.footerLabel, PAD, footerTop);
  ctx.fillStyle = "#8aa39a";
  linkLines.slice(0, 2).forEach((line, i) => drawRichLine(ctx, line, PAD, footerTop + 40 + i * 34, linkFont, linkFont));

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("长图生成失败");
  return saveBlobToDevice(blob, info.filename);
}