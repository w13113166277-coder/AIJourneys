import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";

/** Blob → base64（去掉 `data:...;base64,` 前缀） */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("读取图片数据失败"));
    reader.readAsDataURL(blob);
  });
}

/** 去掉路径分隔符与非法文件名字符（保留中文） */
function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_");
}

/**
 * 把图片 Blob 保存到设备：
 * - 原生（Capacitor App）：base64 写入公开 Documents 目录，Android 落在
 *   `/storage/emulated/0/Documents/`（写入后触发 MediaStore 扫描，相册/文件管理可见）。
 * - Web：触发 `<a download>` 下载。
 *
 * 返回用于 Toast 提示的成功文案。
 */
export async function saveBlobToDevice(blob: Blob, filename: string): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const base64 = await blobToBase64(blob);
    const safeName = sanitizeFilename(filename);
    await Filesystem.writeFile({
      path: safeName,
      data: base64,
      directory: Directory.Documents,
      recursive: true,
    });
    return `已保存到手机「文档/Documents」目录：${safeName}`;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "已开始下载";
}
