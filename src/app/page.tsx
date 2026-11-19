import type { Metadata } from 'next';
import { HomeApp } from './home-app';
import { buildShareMeta } from '@/server/share-meta';

/**
 * 根页面（服务端入口）。
 * 微信/社交平台爬虫抓取分享链接时不会执行 JS，分享卡片的标题/简介/封面
 * 由 generateMetadata 依据 ?poi&trip= / ?guide= 参数从数据库实时产出 og 标签。
 * 普通浏览器访问同样命中该 metadata（无副作用），客户端交互全部在 HomeApp 内完成。
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const flat: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(sp)) flat[k] = Array.isArray(v) ? v[0] : v;
  const { metadata } = await buildShareMeta(flat);
  return metadata;
}

export default function Page(): React.ReactElement {
  return <HomeApp />;
}
