'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminGet, adminSend, type AdminPoi, type PageResult } from '../admin-client';
import { AdminPagination } from '../pagination';
import { POI_TABS } from '@/lib/poi-categories';

/** 游玩点管理：列表 / 搜索筛选 / 删除 / 手动拉取推荐数据入库 */
export default function AdminPoisPage(): React.ReactElement {
  const [data, setData] = useState<PageResult<AdminPoi> | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('');
  const [city, setCity] = useState('');
  const [page, setPage] = useState(1);
  const [refreshCity, setRefreshCity] = useState('');
  const [refreshTab, setRefreshTab] = useState('全部');
  const [refreshing, setRefreshing] = useState(false);
  const [prefetching, setPrefetching] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '10' });
      if (q.trim()) sp.set('q', q.trim());
      if (tab) sp.set('tab', tab);
      if (city.trim()) sp.set('city', city.trim());
      setData(await adminGet<PageResult<AdminPoi>>(`/admin/api/pois?${sp.toString()}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    }
  }, [page, q, tab, city]);

  useEffect(() => {
    void load();
  }, [load]);

  const doDelete = async (poi: AdminPoi): Promise<void> => {
    if (!window.confirm(`确定删除「${poi.name}」？其下旅行/攻略/收藏将一并清理。`)) return;
    try {
      await adminSend(`/admin/api/pois/${poi.id}`, 'DELETE');
      setNotice(`已删除「${poi.name}」`);
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败');
    }
  };

  const doRefresh = async (): Promise<void> => {
    if (!refreshCity.trim()) {
      setError('请先填写要拉取的城市名');
      return;
    }
    setRefreshing(true);
    setError('');
    setNotice('');
    try {
      const r = await adminSend<{ ok: boolean; refreshed: boolean }>('/admin/api/pois/refresh', 'POST', {
        city: refreshCity.trim(),
        tab: refreshTab,
      });
      setNotice(
        r.refreshed
          ? `已从推荐源拉取「${refreshCity.trim()} · ${refreshTab}」并入库`
          : `「${refreshCity.trim()} · ${refreshTab}」数据仍然新鲜，本次未重复拉取`,
      );
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '拉取失败');
    } finally {
      setRefreshing(false);
    }
  };

  const doPrefetchAll = async (): Promise<void> => {
    setPrefetching(true);
    setError('');
    setNotice('');
    try {
      await adminSend<{ ok: boolean; started: boolean }>('/admin/api/pois/prefetch', 'POST', {});
      setNotice('已开始后台拉取所有地区（默认热门城市 + 数据库已有城市 × 全部分类），完成后自动入库，可在服务端日志查看进度');
    } catch (e) {
      setError(e instanceof Error ? e.message : '拉取失败');
    } finally {
      setPrefetching(false);
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">游玩点管理</h1>
        <p className="mt-1 text-sm text-slate-500">推荐源数据入库后的游玩点，可按城市/分类筛选与删除</p>
      </div>

      {/* 手动拉取 */}
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">手动拉取城市</label>
          <input
            value={refreshCity}
            onChange={(e) => setRefreshCity(e.target.value)}
            placeholder="如：杭州"
            className="h-9 w-36 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">分类</label>
          <select
            value={refreshTab}
            onChange={(e) => setRefreshTab(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-emerald-400"
          >
            {POI_TABS.map((t) => (
              <option key={t.key} value={t.key}>
                {t.emoji} {t.key}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={() => void doRefresh()}
          disabled={refreshing}
          className="h-9 rounded-lg bg-emerald-500 px-4 text-sm font-medium text-white transition hover:bg-emerald-600 disabled:opacity-50"
        >
          {refreshing ? '拉取中…' : '从推荐源拉取'}
        </button>
        <button
          onClick={() => void doPrefetchAll()}
          disabled={prefetching}
          className="h-9 rounded-lg border border-emerald-500 bg-white px-4 text-sm font-medium text-emerald-600 transition hover:bg-emerald-50 disabled:opacity-50"
        >
          {prefetching ? '启动中…' : '🗺️ 拉取所有地区'}
        </button>
        <p className="w-full text-xs text-slate-400">「拉取所有地区」会后台遍历默认热门城市 + 数据库已有城市 × 全部分类入库（每周更新一次即可）；单城市/单分类用左侧手动拉取。7 天内新鲜数据不会重复拉取。</p>
      </div>

      {/* 筛选 */}
      <div className="mb-4 flex flex-wrap gap-3">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="搜索名称/城市/地址/简介"
          className="h-9 w-64 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-emerald-400"
        />
        <input
          value={city}
          onChange={(e) => {
            setCity(e.target.value);
            setPage(1);
          }}
          placeholder="城市"
          className="h-9 w-28 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-emerald-400"
        />
        <select
          value={tab}
          onChange={(e) => {
            setTab(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-emerald-400"
        >
          <option value="">全部分类</option>
          {POI_TABS.filter((t) => t.key !== '全部').map((t) => (
            <option key={t.key} value={t.key}>
              {t.key}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600">{error}</div>}
      {notice && <div className="mb-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-600">{notice}</div>}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">名称</th>
              <th className="px-4 py-3 font-medium">分类</th>
              <th className="px-4 py-3 font-medium">城市</th>
              <th className="px-4 py-3 font-medium">价格</th>
              <th className="px-4 py-3 font-medium">旅行数</th>
              <th className="px-4 py-3 font-medium">更新时间</th>
              <th className="px-4 py-3 font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {(data?.items ?? []).map((poi) => (
              <tr key={poi.id} className="hover:bg-slate-50/60">
                <td className="max-w-[220px] px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    {poi.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={poi.image} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" loading="lazy" />
                    ) : (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100">📍</span>
                    )}
                    <span className="truncate font-medium text-slate-800">{poi.name}</span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-600">{poi.category_tab}</span>
                </td>
                <td className="px-4 py-3 text-slate-600">{poi.city}</td>
                <td className="px-4 py-3 text-slate-600">
                  {poi.free ? '免费' : poi.price != null ? `¥${poi.price}` : poi.price_text ?? '—'}
                </td>
                <td className="px-4 py-3 tabular-nums text-slate-600">{poi.trip_count}</td>
                <td className="px-4 py-3 text-xs text-slate-400">{new Date(poi.updated_at).toLocaleString('zh-CN')}</td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => void doDelete(poi)}
                    className="rounded-lg px-2 py-1 text-xs text-rose-500 transition hover:bg-rose-50"
                  >
                    删除
                  </button>
                </td>
              </tr>
            ))}
            {data && data.items.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-400">
                  暂无数据，可用上方「从推荐源拉取」入库
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {data && <AdminPagination page={page} total={data.total} pageSize={data.page_size} onPage={setPage} />}
    </div>
  );
}
