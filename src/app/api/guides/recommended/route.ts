import { NextResponse } from 'next/server';
import { listRecommendedGuides, type GuideSort } from '@/server/guides-repo';
import { getCurrentUser } from '@/server/auth';
import { clampPage, clampPageSize } from '@/lib/paging';

export const dynamic = 'force-dynamic';

const SORTS = new Set<GuideSort>(['score', 'likes', 'latest']);

/**
 * GET /api/guides/recommended?page=1&page_size=10&sort=score|likes|latest
 * 攻略广场（公开，仅 is_public）：评分最高 / 点赞最多 / 最新，分页；登录时附带 liked
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const page = clampPage(url.searchParams.get('page'));
    const pageSize = clampPageSize(url.searchParams.get('page_size'), 10, 20);
    const sortParam = url.searchParams.get('sort') ?? 'score';
    const sort: GuideSort = SORTS.has(sortParam as GuideSort) ? (sortParam as GuideSort) : 'score';
    const user = await getCurrentUser();
    const { items, total } = await listRecommendedGuides({ page, pageSize, sort, viewerId: user?.id ?? null });
    return NextResponse.json({ items, total, page, page_size: pageSize, sort });
  } catch (err) {
    console.error('[GET /api/guides/recommended]', err);
    return NextResponse.json({ error: '推荐攻略加载失败，请稍后重试' }, { status: 500 });
  }
}
