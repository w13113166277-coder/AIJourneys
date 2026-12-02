/**
 * 分享落地页元数据查询（供根页面 generateMetadata 使用）。
 * 微信/社交平台爬虫抓取 ?poi&trip= 或 ?guide= 链接时，由此产出
 * og:title / og:description / og:image，决定聊天窗口中的图文卡片。
 */
import type { Metadata } from 'next';
import { getPoiRow } from '@/server/pois-repo';
import { getTripRow, isTripJoinable } from '@/server/trips-repo';
import { getGuide } from '@/server/guides-repo';

const DEFAULT_TITLE = 'AI旅行 · 智能推荐，约伴出发';
const DEFAULT_DESC = 'AI 为你发现身边值得去的地方：智能推荐游玩点、一键生成攻略、发起或加入同行旅行。约上搭子，说走就走！';

export function getSiteOrigin(): string {
  const domain = process.env.COZE_PROJECT_DOMAIN_DEFAULT;
  if (!domain) return 'http://localhost:5000';
  return domain.startsWith('http') ? domain : `https://${domain}`;
}

/** 从 markdown 提取纯文本前 n 字作为简介 */
function plainExcerpt(markdown: string | null | undefined, n = 60): string | null {
  if (!markdown) return null;
  const text = markdown
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_>`#-]/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' · ');
  if (!text) return null;
  return text.length > n ? `${text.slice(0, n)}…` : text;
}

interface MetaResult {
  metadata: Metadata;
  share: {
    title: string;
    desc: string;
    image: string | null;
  };
}

/**
 * 根据落地页查询参数生成 Metadata 与分享信息。
 * - ?poi=<id>&trip=<id>：具体旅行（名称/日期/集合点）
 * - ?poi=<id>：游玩点
 * - ?guide=<id>：攻略
 */
export async function buildShareMeta(searchParams: Record<string, string | undefined>): Promise<MetaResult> {
  const origin = getSiteOrigin();
  const fallbackImage = `${origin}/og-default.png`;
  const title = DEFAULT_TITLE;
  const description = DEFAULT_DESC;
  const image: string | null = fallbackImage;

  try {
    // 攻略落地页
    const guideId = searchParams.guide ? Number(searchParams.guide) : NaN;
    if (guideId) {
      const guide = await getGuide(guideId, null);
      if (guide && guide.is_public && guide.status !== 'removed') {
        // 与旅行分享格式对齐：兜底描述第一字段=旅行地点，不展示「AI生成」来源标识
        const place = guide.poi_name?.trim() || '自定义攻略';
        const desc =
          plainExcerpt(guide.content, 64) ||
          `${place} · ${guide.days || 1} 天行程 · 评分 ${guide.score} · ${guide.like_count} 人点赞`;
        return {
          metadata: wrapMeta(`「${guide.title}」AI旅行攻略`, desc, guide.poi_image || fallbackImage),
          share: { title: `「${guide.title}」攻略`, desc, image: guide.poi_image || fallbackImage },
        };
      }
    }

    // 旅行 / 游玩点落地页
    const poiId = searchParams.poi ? Number(searchParams.poi) : NaN;
    const tripId = searchParams.trip ? Number(searchParams.trip) : NaN;
    if (poiId) {
      const poi = await getPoiRow(poiId);
      if (poi) {
        if (tripId) {
          const trip = await getTripRow(tripId);
          // 已截止 / 已出发 / 已满员：不再生成「加入同行」招募卡片，回退为游玩点卡片
          if (trip && trip.poi_id === poiId && (await isTripJoinable(trip))) {
            const date = `${trip.depart_date.slice(5).replace('-', '月')}日出发`;
            const gather = trip.gather_place_name ? ` · 集合：${trip.gather_place_name}` : '';
            const desc = `${date} · 限 ${trip.max_people} 人同行${gather}｜一起去「${poi.name}」，点我查看行程加入同行`;
            return {
              metadata: wrapMeta(`约你一起去${poi.name}！${date}`, desc, poi.image || fallbackImage),
              share: { title: `约你一起去${poi.name}！${date}`, desc, image: poi.image || fallbackImage },
            };
          }
        }
        const desc = poi.city
          ? `${poi.city}·${poi.name}${poi.free ? '（免费）' : poi.price_text ? `（${poi.price_text}）` : ''}，看看 AI 推荐的周边玩法与同行旅行`
          : `看看「${poi.name}」的游玩攻略与同行旅行`;
        return {
          metadata: wrapMeta(`${poi.name} · AI旅行推荐`, desc, poi.image || fallbackImage),
          share: { title: `${poi.name} · AI旅行推荐`, desc, image: poi.image || fallbackImage },
        };
      }
    }
  } catch (err) {
    console.error('[share-meta] 生成分享元数据失败', err);
  }

  return {
    metadata: wrapMeta(title, description, fallbackImage),
    share: { title, desc: description, image },
  };
}

function wrapMeta(title: string, description: string, image: string): Metadata {
  return {
    metadataBase: new URL(getSiteOrigin()),
    title,
    description,
    openGraph: {
      title,
      description,
      url: './',
      siteName: 'AI旅行',
      locale: 'zh_CN',
      type: 'website',
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
    other: {
      // 微信部分客户端读取 itemprop / 自定义字段
      'og:image:width': '1200',
      'og:image:height': '630',
    },
  };
}
