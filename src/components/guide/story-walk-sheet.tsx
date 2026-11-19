'use client';

/**
 * 城市主题故事漫游：选城市 + 主题 → 锚定库内游玩点 → AI 串成有叙事感的主题漫步路线 → 保存
 * 入口：攻略 Tab 顶部「城市故事漫游」横幅
 */
import { useState } from 'react';
import { Footprints, Loader2, MapPin, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { storyWalk, saveGuide, type StoryWalkResult } from '@/lib/api';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Markdown } from '@/components/guide/markdown';
import { PublicToggle } from '@/components/guide/guide-shared';
import type { CurrentUser } from '@/lib/types';
import { cn } from '@/lib/utils';

const CITY_CHIPS = ['杭州', '北京', '上海', '成都', '西安', '南京'];
const THEME_CHIPS = ['诗词江南', '胡同烟火', '民国旧影', '山水禅意', '市井美食', '夜色漫步'];

export function StoryWalkSheet({ open, user, onClose, onRequireLogin, onSaved }: {
  open: boolean;
  user: CurrentUser | null;
  onClose: () => void;
  onRequireLogin: () => void;
  onSaved: () => void;
}) {
  const [city, setCity] = useState('杭州');
  const [theme, setTheme] = useState('诗词江南');
  const [days, setDays] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<StoryWalkResult | null>(null);
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);

  const reset = (): void => {
    setResult(null);
    setError(null);
    setBusy(false);
  };

  const doGenerate = async (): Promise<void> => {
    if (busy) return;
    const c = city.trim();
    if (!c) {
      setError('请先填写或选择一座城市');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await storyWalk(c, theme.trim() || '城市印象', days);
      setResult(res);
      if (res.pois.length === 0) toast.info('库内暂无该城市的游玩点，先去首页探索这座城市吧');
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const doSave = async (): Promise<void> => {
    if (!result?.markdown || !result.title || result.pois.length === 0 || saving) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setSaving(true);
    try {
      await saveGuide({
        poi_id: result.pois[0].id,
        title: result.title,
        content: result.markdown,
        source: 'ai',
        days: result.days,
        budget: null,
        is_public: isPublic,
      });
      toast.success('故事漫游已保存');
      onSaved();
      reset();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="城市主题故事漫游" size="full">
      <div className="space-y-3 pb-4">
        <p className="text-[12px] leading-relaxed text-ink-soft">
          选一座城、定一个主题，AI 把库内游玩点串成一条有起承转合的故事漫步路线——史实与传说交织，按天分段，附出片机位与贴士。
        </p>

        {!result && (
          <>
            {/* 城市 */}
            <div>
              <p className="mb-1.5 text-[12px] font-bold text-ink">城市</p>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value.slice(0, 64))}
                placeholder="输入城市名，如 杭州"
                className="h-10 w-full rounded-xl bg-ink/[0.05] px-3 text-[13px] text-ink outline-none placeholder:text-ink/35"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {CITY_CHIPS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCity(c)}
                    className={cn(
                      'h-7 rounded-full px-3 text-[11px] font-bold transition active:scale-95',
                      city === c ? 'bg-mint text-white' : 'bg-ink/[0.05] text-ink-soft',
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {/* 主题 */}
            <div>
              <p className="mb-1.5 text-[12px] font-bold text-ink">主题</p>
              <input
                value={theme}
                onChange={(e) => setTheme(e.target.value.slice(0, 40))}
                placeholder="自定义主题，如 西湖诗词、老北京胡同"
                className="h-10 w-full rounded-xl bg-ink/[0.05] px-3 text-[13px] text-ink outline-none placeholder:text-ink/35"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {THEME_CHIPS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTheme(t)}
                    className={cn(
                      'h-7 rounded-full px-3 text-[11px] font-bold transition active:scale-95',
                      theme === t ? 'bg-sun text-amber-900' : 'bg-ink/[0.05] text-ink-soft',
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* 天数 */}
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-ink">行程天数</span>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={
                      days === d
                        ? 'h-10 min-w-[54px] flex-1 rounded-xl bg-mint text-sm font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                        : 'h-10 min-w-[54px] flex-1 rounded-xl bg-white text-sm font-semibold text-ink-soft transition active:scale-95'
                    }
                  >
                    {d} 天
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {error && <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-xs leading-relaxed text-coral">{error}</p>}

        {!result && (
          <button
            type="button"
            disabled={busy || !city.trim()}
            onClick={() => void doGenerate()}
            className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-sun to-coral text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> AI 正在串联城市故事线…
              </>
            ) : (
              <>
                <Footprints className="h-4 w-4" /> 生成故事漫游
              </>
            )}
          </button>
        )}

        {result && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-gradient-to-br from-sun/15 to-coral/10 p-3">
              <p className="text-[14px] font-extrabold text-ink">「{result.theme}·{result.city}」</p>
              <p className="mt-0.5 text-[11px] text-ink-soft">{result.days} 日故事漫游 · 串联 {result.pois.length} 个游玩点</p>
            </div>

            {result.pois.length === 0 ? (
              <div className="rounded-2xl bg-white p-4 text-center shadow-sm">
                <p className="text-sm font-bold text-ink">库内暂无「{result.city}」的游玩点</p>
                <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
                  先去首页搜索定位到这座城市，让系统推荐并入库游玩点，再回来生成故事漫游。
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {result.pois.map((p, i) => (
                    <span
                      key={p.id}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold',
                        i === 0 ? 'bg-mint/15 text-mint-deep' : 'bg-ink/[0.05] text-ink-soft',
                      )}
                    >
                      <MapPin className="h-3 w-3 shrink-0" /> {p.name}
                    </span>
                  ))}
                </div>

                {result.markdown && (
                  <div className="rounded-2xl bg-white p-4 shadow-sm">
                    <Markdown text={result.markdown} />
                  </div>
                )}

                <PublicToggle checked={isPublic} onChange={setIsPublic} />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={reset}
                    className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-ink/[0.05] text-sm font-bold text-ink transition active:scale-[0.98]"
                  >
                    <RefreshCw className="h-4 w-4" /> 换个主题
                  </button>
                  <button
                    type="button"
                    disabled={saving || !result.markdown}
                    onClick={() => void doSave()}
                    className="flex h-11 flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-mint text-sm font-bold text-ink shadow-mint transition active:scale-[0.98] disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {user ? '保存故事漫游' : '登录后保存'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}