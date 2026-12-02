import { NextResponse } from 'next/server';
import { listRecommendedGuideCities, listRecommendedGuides, type GuideSort } from '@/server/guides-repo';
import { getCurrentUser } from '@/server/auth';
import { clampPage, clampPageSize } from '@/lib/paging';
import type { GuideFilters, GuideSource } from '@/lib/types';

export const dynamic = 'force-dynamic';

const SORTS = new Set<GuideSort>(['score', 'likes', 'latest']);
const DAYS = new Set(['1', '2', '3', '4+']);
const SOURCES = new Set<GuideSource>(['ai', 'custom']);

/**
 * GET /api/guides/recommended?page=1&page_size=10&sort=score|likes|latest
 *   &city=杭州&days=1|2|3|4+&source=ai|custom
 * 攻略广场（公开，仅 is_public）：排序 + 城市/天数/来源筛选，分页；登录时附带 liked
 * 响应额外返回 cities（筛选城市选项）
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const page = clampPage(url.searchParams.get('page'));
    const pageSize = clampPageSize(url.searchParams.get('page_size'), 10, 20);
    const sortParam = url.searchParams.get('sort') ?? 'score';
    const sort: GuideSort = SORTS.has(sortParam as GuideSort) ? (sortParam as GuideSort) : 'score';

    const cityParam = (url.searchParams.get('city') ?? '').trim();
    const city = cityParam ? cityParam.slice(0, 32) : null;
    const daysParam = url.searchParams.get('days') ?? '';
    const days: GuideFilters['days'] =
      daysParam === '4+' ? '4+' : DAYS.has(daysParam) ? (Number(daysParam) as 1 | 2 | 3) : null;
    const sourceParam = url.searchParams.get('source') ?? '';
    const source: GuideSource | null = SOURCES.has(sourceParam as GuideSource) ? (sourceParam as GuideSource) : null;

    const user = await getCurrentUser();
    const [{ items, total }, cities] = await Promise.all([
      listRecommendedGuides({ page, pageSize, sort, viewerId: user?.id ?? null, filters: { city, days, source } }),
      listRecommendedGuideCities(),
    ]);
    return NextResponse.json({
      items,
      total,
      page,
      page_size: pageSize,
      sort,
      cities,
      filters: { city, days, source },
    });
  } catch (err) {
    console.error('[GET /api/guides/recommended]', err);
    return NextResponse.json({ error: '推荐攻略加载失败，请稍后重试' }, { status: 500 });
  }
}
