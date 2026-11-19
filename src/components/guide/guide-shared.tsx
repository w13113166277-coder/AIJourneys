'use client';

/** 攻略相关共享工具与组件：图片压缩 + 公开开关（独立模块，避免 guide-sheet ↔ guide-plans 循环依赖） */

/** 压缩图片为 ≤2MB base64 的 JPEG dataUrl（逐级降尺寸/质量） */
export async function compressImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  let img: HTMLImageElement | null = null;
  try {
    img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('图片读取失败，请换一张试试'));
      el.src = url;
    });
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    for (const [maxDim, quality] of [[1600, 0.85], [1280, 0.7], [1024, 0.55]] as const) {
      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      const w = Math.max(1, Math.round(srcW * scale));
      const h = Math.max(1, Math.round(srcH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('当前浏览器不支持图片压缩');

      // 超大相机照片（如 48MP）直接 drawImage 会把整张原图上传为 GPU 纹理，超出
      // 设备纹理上限会静默失败，导致导出 JPEG 全黑。改用 createImageBitmap 的
      // resize 在解码器内降采样，避免该问题（无 createImageBitmap 的旧 WebView 回退）。
      let bitmap: ImageBitmap | null = null;
      if (typeof createImageBitmap === 'function') {
        try {
          bitmap = await createImageBitmap(file, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
        } catch {
          bitmap = null;
        }
      }
      try {
        if (bitmap) {
          ctx.drawImage(bitmap, 0, 0, w, h);
        } else {
          ctx.drawImage(img, 0, 0, w, h);
        }
      } finally {
        if (bitmap) bitmap.close();
      }

      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= 2_000_000) return dataUrl;
    }
    throw new Error('图片过大，请裁剪后重试');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 公开到攻略广场开关 */
export function PublicToggle({
  checked,
  onChange,
  className,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between rounded-2xl bg-white px-4 py-3 ${className ?? ''}`}
    >
      <span className="flex flex-col items-start">
        <span className="text-[13px] font-semibold text-ink">公开到攻略广场</span>
        <span className="text-[11px] text-ink-soft/70">{checked ? '其他用户可查看、点赞与评论' : '仅自己可见，不会出现在攻略广场'}</span>
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-mint' : 'bg-ink/15'}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`}
        />
      </span>
    </button>
  );
}