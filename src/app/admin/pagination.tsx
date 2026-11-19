'use client';

function pageWindow(page: number, totalPages: number): (number | '...')[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages: (number | '...')[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(totalPages - 1, page + 1);
  if (start > 2) pages.push('...');
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < totalPages - 1) pages.push('...');
  pages.push(totalPages);
  return pages;
}

export function AdminPagination(props: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (p: number) => void;
}): React.ReactElement | null {
  const totalPages = Math.max(1, Math.ceil(props.total / props.pageSize));
  if (props.total <= props.pageSize) return null;
  const pages = pageWindow(props.page, totalPages);
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <span className="text-slate-500">
        共 {props.total} 条 · 第 {props.page}/{totalPages} 页
      </span>
      <div className="flex items-center gap-1.5">
        <button
          disabled={props.page <= 1}
          onClick={() => props.onPage(props.page - 1)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 disabled:opacity-40"
        >
          上一页
        </button>
        {pages.map((p, i) =>
          p === '...' ? (
            <span key={`e${i}`} className="px-1 text-slate-400">
              …
            </span>
          ) : (
            <button
              key={p}
              onClick={() => props.onPage(p)}
              className={`h-8 min-w-8 rounded-lg px-2 text-sm transition ${
                p === props.page
                  ? 'bg-emerald-500 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {p}
            </button>
          ),
        )}
        <button
          disabled={props.page >= totalPages}
          onClick={() => props.onPage(props.page + 1)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 disabled:opacity-40"
        >
          下一页
        </button>
      </div>
    </div>
  );
}
