/**
 * 旅行分享海报（Canvas 前端生成 PNG 并下载）
 * 设计：薄荷渐变背景 + 白色卡片（📍地点 / 📅日期 / 👥人数 / 🚩集合）+ 链接
 */
import { formatDateCN } from "./geo";
import { saveBlobToDevice } from "./native-save";

export interface TripPosterInfo {
  poiName: string;
  poiCity?: string | null;
  departDate: string;
  maxPeople: number;
  joinedCount: number;
  gatherPlace?: string | null;
  note?: string | null;
  link: string;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 文本自动换行绘制，返回占用行数 */
function drawWrapped(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): number {
  // 按 Unicode 码点拆分，避免 emoji（代理对）被拆开
  const chars = Array.from(text);
  let line: string[] = [];
  let lines = 0;

  const drawLine = (segs: string[], withEllipsis: boolean): void => {
    ctx.fillText(withEllipsis ? segs.join("") + "…" : segs.join(""), x, y + lines * lineHeight);
    lines += 1;
  };

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ctx.measureText(line.join("") + ch).width > maxWidth && line.length > 0) {
      if (lines >= maxLines - 1) {
        // 已是最后一行：用当前行 + 剩余文本填充，末尾加省略号（仅当确有溢出）
        const rest = line.slice();
        // 若整行 + "…" 超宽，从尾部裁剪直到放得下
        while (rest.length > 0 && ctx.measureText(rest.join("") + "…").width > maxWidth) {
          rest.pop();
        }
        for (let j = i; j < chars.length; j++) {
          const c = chars[j];
          if (ctx.measureText(rest.join("") + c + "…").width > maxWidth) break;
          rest.push(c);
        }
        drawLine(rest, true);
        return lines;
      }
      // 正常换行：画满当前行，游标下移
      drawLine(line, false);
      line = [ch];
    } else {
      line.push(ch);
    }
  }
  if (line.length > 0) drawLine(line, false);
  return lines;
}

export async function downloadTripPoster(info: TripPosterInfo): Promise<string> {
  const W = 750;
  const H = 1100;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前环境不支持海报生成");

  // 背景：薄荷渐变
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#5EC4A0");
  bg.addColorStop(1, "#3BA87F");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 装饰圆
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.beginPath(); ctx.arc(640, 140, 180, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(90, 980, 220, 0, Math.PI * 2); ctx.fill();

  // 品牌
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.font = "bold 34px 'Noto Sans SC', sans-serif";
  ctx.fillText("AI旅行 · 约伴出行", 48, 84);

  // 白色主卡片
  const cardX = 48;
  const cardY = 150;
  const cardW = W - 96;
  const cardH = 720;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fill();

  // 标题
  ctx.fillStyle = "#1a2b26";
  ctx.font = "bold 52px 'Noto Sans SC', sans-serif";
  const titleLines = drawWrapped(ctx, `一起去「${info.poiName}」`, cardX + 40, cardY + 92, cardW - 80, 64, 2);

  let cursorY = cardY + 92 + titleLines * 64 + 16;

  // 城市徽章
  if (info.poiCity) {
    ctx.font = "28px 'Noto Sans SC', sans-serif";
    const cityText = `📍 ${info.poiCity}`;
    const cw = ctx.measureText(cityText).width + 36;
    ctx.fillStyle = "#E8F7F1";
    roundRect(ctx, cardX + 40, cursorY, cw, 52, 26);
    ctx.fill();
    ctx.fillStyle = "#2E9E77";
    ctx.fillText(cityText, cardX + 58, cursorY + 36);
    cursorY += 52;
  }

  // 分隔线
  cursorY += 36;
  ctx.strokeStyle = "#eee";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX + 40, cursorY);
  ctx.lineTo(cardX + cardW - 40, cursorY);
  ctx.stroke();

  // 信息行
  ctx.font = "32px 'Noto Sans SC', sans-serif";
  ctx.fillStyle = "#33463f";
  const rows: Array<[string, string]> = [
    ["📅 出发日期", formatDateCN(info.departDate)],
    ["👥 同行人数", `${info.joinedCount}/${info.maxPeople} 人`],
  ];
  if (info.gatherPlace) rows.push(["🚩 集合地点", info.gatherPlace]);
  for (const [label, value] of rows) {
    cursorY += 66;
    ctx.fillStyle = "#8aa39a";
    ctx.fillText(label, cardX + 40, cursorY);
    ctx.fillStyle = "#1a2b26";
    ctx.font = "bold 32px 'Noto Sans SC', sans-serif";
    ctx.fillText(value, cardX + 40, cursorY + 46);
    ctx.font = "32px 'Noto Sans SC', sans-serif";
    cursorY += 46;
  }

  // 备注
  if (info.note) {
    cursorY += 30;
    ctx.fillStyle = "#f7f9f8";
    roundRect(ctx, cardX + 40, cursorY, cardW - 80, 108, 16);
    ctx.fill();
    ctx.fillStyle = "#5c7068";
    ctx.font = "26px 'Noto Sans SC', sans-serif";
    drawWrapped(ctx, `💬 ${info.note}`, cardX + 64, cursorY + 44, cardW - 128, 36, 2);
  }

  // 底部链接区
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 30px 'Noto Sans SC', sans-serif";
  ctx.fillText("复制链接，打开 AI旅行 一起出发：", 48, 948);
  ctx.font = "26px 'Noto Sans SC', sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  drawWrapped(ctx, info.link, 48, 996, W - 96, 34, 2);

  // 导出下载
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("海报生成失败");
  return saveBlobToDevice(blob, `${info.poiName}-旅行海报.png`);
}
