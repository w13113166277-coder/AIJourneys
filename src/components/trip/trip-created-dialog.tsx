'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Check as CheckIcon,
  Loader2,
  MapPin,
  MessagesSquare,
  PartyPopper,
  Share2,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { PoiDetail } from '@/lib/types';
import type { TripSummary } from '@/lib/types';
import { buildTripShareUrl, copyText, shareLink, shareResultToast } from '@/lib/share';
import { downloadTripPoster } from '@/lib/share-poster';
import { formatDateCN, formatDateTimeCN } from '@/lib/geo';
import { generateGuideStream, saveGuide, linkTripGuide } from '@/lib/api';
import { Markdown } from '@/components/guide/markdown';
import { Pressable } from '@/components/common/pressable';
import { cn } from '@/lib/utils';

type GuidePhase = 'idle' | 'generating' | 'saving' | 'saved' | 'stopped' | 'error';

/** 弹窗退场时长（exit-faster-than-enter：170ms ≈ 进场 trip-dialog-up 260ms 的 ~65%） */
const DIALOG_EXIT_MS = 170;

interface TripCreatedDialogProps {
  open: boolean;
  trip: TripSummary | null;
  poi: PoiDetail | null;
  /** 进入旅行群聊（全屏） */
  onEnterChat: () => void;
  /** 关闭弹窗（留在旅行详情） */
  onClose: () => void;
  /** 打开攻略详情（edit=true 直达编辑面板） */
  onOpenGuide: (guideId: number, edit?: boolean) => void;
  /** 攻略生成并关联成功后通知父组件刷新 */
  onGuideLinked?: () => void;
}

/**
 * 发起旅行成功弹窗：行程摘要 + 自动生成 AI 攻略（可编辑）+ 分享链接 + 进群聊。
 * z-[3000] 高于 BottomSheet（z-2000）。
 */
export function TripCreatedDialog({ open, trip: tripProp, poi: poiProp, onEnterChat, onClose, onOpenGuide, onGuideLinked }: TripCreatedDialogProps) {
  // 退场期间保留最近一次非空 trip/poi（open=false 时 props 已为 null），让退场动画完整渲染
  const tripRef = useRef<TripSummary | null>(tripProp);
  if (tripProp) tripRef.current = tripProp;
  const trip = tripProp ?? tripRef.current;
  const poiRef = useRef<PoiDetail | null>(poiProp);
  if (poiProp) poiRef.current = poiProp;
  const poi = poiProp ?? poiRef.current;

  // 挂载后切换 visible：进入下一帧触发进场动画，关闭延迟 DIALOG_EXIT_MS 后再卸载
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    if (open) {
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    const t = window.setTimeout(() => setVisible(false), DIALOG_EXIT_MS);
    return () => window.clearTimeout(t);
  }, [mounted, open]);

  const [copied, setCopied] = useState(false);
  const [posterBusy, setPosterBusy] = useState(false);

  // AI 攻略自动生成
  const [guidePhase, setGuidePhase] = useState<GuidePhase>('idle');
  const [guideDays, setGuideDays] = useState(1);
  const [guideText, setGuideText] = useState('');
  const [guideError, setGuideError] = useState('');
  const [savedGuideId, setSavedGuideId] = useState<number | null>(null);
  const [savedTitle, setSavedTitle] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pendingRef = useRef('');
  const flushTimerRef = useRef<number | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);

  const startGeneration = useCallback(async (days: number): Promise<void> => {
    if (!trip || !poi) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setGuideDays(days);
    setGuidePhase('generating');
    setGuideText('');
    setGuideError('');
    pendingRef.current = '';
    // 增量片段 100ms 节流合并渲染，避免逐 token 重渲染 Markdown 卡顿
    const flush = (): void => {
      flushTimerRef.current = null;
      const t = pendingRef.current;
      pendingRef.current = '';
      if (t) setGuideText((v) => v + t);
    };
    try {
      const g = await generateGuideStream(
        { poi_id: trip.poi_id, travel_date: trip.depart_date, days, budget: trip.budget ?? null },
        (text) => {
          pendingRef.current += text;
          if (flushTimerRef.current == null) flushTimerRef.current = window.setTimeout(flush, 100);
        },
        controller.signal,
      );
      if (abortRef.current !== controller) return;
      setGuidePhase('saving');
      const { guide } = await saveGuide({
        poi_id: g.poi_id,
        title: g.title,
        source: 'ai',
        content: g.markdown,
        travel_date: g.travel_date,
        days: g.days,
        budget: g.budget,
        is_public: true,
      });
      await linkTripGuide(trip.id, guide.id);
      if (abortRef.current !== controller) return;
      setSavedGuideId(guide.id);
      setSavedTitle(g.title);
      setGuidePhase('saved');
      onGuideLinked?.();
      toast.success('AI 攻略已生成并关联到本次旅行 ✨');
    } catch (err) {
      if (controller.signal.aborted) {
        if (abortRef.current === controller) setGuidePhase('stopped');
        return;
      }
      if (abortRef.current !== controller) return;
      setGuidePhase('error');
      setGuideError(err instanceof Error ? err.message : '生成失败，请重试');
    } finally {
      if (flushTimerRef.current != null) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingRef.current = '';
    }
  }, [trip, poi, onGuideLinked]);

  // 始终通过 ref 调用最新生成函数，避免自动启动 effect 依赖函数身份
  const startRef = useRef(startGeneration);
  useEffect(() => {
    startRef.current = startGeneration;
  }, [startGeneration]);

  // 发起后自动在后台生成攻略：按 trip 只启动一次，不随弹窗开关反复重启；
  // 关闭弹窗不中止（后台继续生成并保存），重新打开时显示最新进度
  const generationStartedRef = useRef<number | null>(null);
  useEffect(() => {
    if (!trip) return;
    const isNewTrip = generationStartedRef.current !== trip.id;
    if (isNewTrip) {
      generationStartedRef.current = trip.id;
      setCopied(false);
      setGuideText('');
      setGuideError('');
      setSavedGuideId(null);
      setSavedTitle(null);
      setGuideDays(1);
    }
    if (trip.guide_id != null) {
      setSavedGuideId(trip.guide_id);
      setGuidePhase('saved');
      return;
    }
    if (!isNewTrip) return; // 已启动过（生成中/已生成），不重复启动
    setGuidePhase('idle');
    // 延迟启动：StrictMode 双挂载时首次定时器被清理，只真正启动一次
    const timer = window.setTimeout(() => startRef.current(1), 350);
    return () => window.clearTimeout(timer);
  }, [trip]);

  // 卸载清理节流定时器
  useEffect(() => {
    return () => {
      if (flushTimerRef.current != null) clearTimeout(flushTimerRef.current);
    };
  }, []);

  // 流式预览跟随滚动到底部
  useEffect(() => {
    if (guidePhase !== 'generating') return;
    const el = previewRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [guideText, guidePhase]);

  // 打开时锁定背景滚动
  useEffect(() => {
    if (open) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [open]);

  if (!mounted || (!open && !visible) || !trip) return null;

  const shareUrl = buildTripShareUrl({ poiId: trip.poi_id, tripId: trip.id });
  const shareTitle = `我在「${poi?.name ?? 'AI旅行'}」发起了 ${formatDateCN(trip.depart_date)} 的旅行，一起吗？`;

  const handleCopy = async (): Promise<void> => {
    const ok = await copyText(shareUrl);
    if (ok) {
      setCopied(true);
      toast.success('邀请链接已复制，快去发给好友吧');
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error('复制失败，请长按链接手动复制');
    }
  };

  const handleSystemShare = async (): Promise<void> => {
    const result = await shareLink({ title: shareTitle, text: shareTitle, url: shareUrl });
    if (result === 'copied') {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
    const tip = shareResultToast(result);
    if (tip) {
      if (result === 'failed') toast.error(tip);
      else toast.success(tip);
    }
  };

  /** 生成分享海报（Canvas 前端绘制）并下载 PNG */
  const handlePoster = async (): Promise<void> => {
    setPosterBusy(true);
    try {
      const msg = await downloadTripPoster({
        poiName: poi?.name ?? '旅行目的地',
        poiCity: poi?.city ?? null,
        departDate: trip.depart_date,
        maxPeople: trip.max_people,
        joinedCount: trip.participant_count,
        gatherPlace: trip.gather_place_name,
        note: trip.note,
        link: shareUrl,
      });
      toast.success(msg);
    } catch {
      toast.error('海报生成失败，请重试');
    } finally {
      setPosterBusy(false);
    }
  };

  const stopGeneration = (): void => {
    abortRef.current?.abort();
  };

  const showDaysPicker = guidePhase === 'idle' || guidePhase === 'generating' || guidePhase === 'stopped' || guidePhase === 'error';

  return (
    <div className="fixed inset-0 z-[3000] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      {/* 遮罩 */}
      <div className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]" onClick={onClose} />

      {/* 卡片 */}
      <div
        className={cn(
          'relative max-h-[92vh] w-full max-w-[420px] overflow-y-auto rounded-t-3xl bg-cream p-5 shadow-2xl sm:rounded-3xl pb-[max(20px,env(safe-area-inset-bottom))]',
          open ? '[animation:trip-dialog-up_.26s_cubic-bezier(0.32,0.72,0,1)]' : 'trip-dialog-leave',
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white text-ink-soft transition active:scale-90"
        >
          <X className="h-4 w-4" />
        </button>

        {/* 成功头图区 */}
        <div className="flex flex-col items-center pt-2 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-mint/15">
            <CheckCircle2 className="h-9 w-9 text-mint-deep" />
          </div>
          <h2 className="mt-3 flex items-center gap-1.5 text-lg font-extrabold text-ink">
            旅行已发起
            <PartyPopper className="h-5 w-5 text-sun" />
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
            系统已自动建好旅行群聊，邀请好友加入后即可在群里沟通行程
          </p>
        </div>

        {/* 行程摘要 */}
        <div className="mt-4 rounded-2xl bg-white p-3.5">
          <p className="truncate text-sm font-bold text-ink">{poi?.name ?? '旅行目的地'}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-ink-soft">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-sky" />
              {formatDateCN(trip.depart_date)} 出发
            </span>
            <span className="inline-flex items-center gap-1">
              <MessagesSquare className="h-3 w-3 text-mint-deep" />1/{trip.max_people} 人
            </span>
          </p>
          {trip.gather_place_name && (
            <p className="mt-1.5 flex items-start gap-1 text-[11px] font-semibold text-ink-soft">
              <MapPin className="mt-px h-3 w-3 shrink-0 text-coral" />
              <span>
                {trip.gather_place_name}
                {trip.gather_at ? ` · ${formatDateTimeCN(trip.gather_at)} 集合` : ''}
              </span>
            </p>
          )}
        </div>

        {/* AI 行程攻略：发起后自动生成，保存并关联到旅行，可查看/编辑 */}
        <div className="mt-3 rounded-2xl bg-white p-3.5">
          <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
            <Sparkles className="h-3.5 w-3.5 text-mint-deep" /> AI 行程攻略
            {guidePhase === 'generating' && <span className="font-semibold text-ink-soft">· 自动生成中</span>}
            {guidePhase === 'saved' && <span className="font-semibold text-mint-deep">· 已关联到旅行</span>}
          </p>

          {showDaysPicker && (
            <div className="mt-2 flex items-center gap-2">
              <span className="shrink-0 text-[11px] font-semibold text-ink-soft">玩几天</span>
              <div className="flex gap-1.5">
                {[1, 2, 3].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      if (guidePhase !== 'generating' || d !== guideDays) void startGeneration(d);
                    }}
                    className={
                      guideDays === d
                        ? 'h-7 rounded-full bg-mint px-2.5 text-[11px] font-bold text-white transition active:scale-95'
                        : 'h-7 rounded-full bg-cream px-2.5 text-[11px] font-semibold text-ink-soft transition active:scale-95'
                    }
                  >
                    {d} 天
                  </button>
                ))}
              </div>
              {guidePhase === 'generating' && (
                <button
                  type="button"
                  onClick={stopGeneration}
                  className="ml-auto flex h-7 shrink-0 items-center gap-1 rounded-full bg-coral/10 px-2.5 text-[11px] font-bold text-coral transition active:scale-95"
                >
                  <Square className="h-2.5 w-2.5 fill-current" /> 停止
                </button>
              )}
            </div>
          )}

          {guidePhase === 'idle' && (
            <p className="mt-2 text-[11px] text-ink-soft">即将为本次旅行自动撰写攻略…</p>
          )}

          {guidePhase === 'generating' && (
            guideText ? (
              <div ref={previewRef} className="mt-2 max-h-[160px] overflow-y-auto rounded-xl bg-cream/70 p-2.5">
                <Markdown text={guideText} />
              </div>
            ) : (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-soft">
                <Loader2 className="h-3 w-3 animate-spin" /> AI 正在规划行程，约需 20-40 秒，完成后自动保存…
              </p>
            )
          )}

          {guidePhase === 'saving' && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-mint-deep">
              <Loader2 className="h-3 w-3 animate-spin" /> 正在保存攻略并关联到旅行…
            </p>
          )}

          {guidePhase === 'saved' && savedGuideId != null && (
            <div className="mt-2">
              {savedTitle && <p className="truncate text-[12px] font-semibold text-ink">✨ {savedTitle}</p>}
              <div className="mt-2 flex gap-2">
                <Pressable
                  type="button"
                  onClick={() => onOpenGuide(savedGuideId)}
                  className="flex h-9 flex-1 items-center justify-center rounded-xl bg-mint/15 text-[12px] font-bold text-mint-deep"
                >
                  查看攻略
                </Pressable>
                <Pressable
                  type="button"
                  onClick={() => onOpenGuide(savedGuideId, true)}
                  className="flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-mint text-[12px] font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)]"
                >
                  ✏️ 编辑攻略
                </Pressable>
              </div>
              <p className="mt-1.5 text-[10px] text-ink-soft/70">攻略已自动保存，可随时编辑或让 AI 按要求修改</p>
            </div>
          )}

          {guidePhase === 'stopped' && (
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-[11px] text-ink-soft">已停止生成，可调整天数后重来</p>
              <Pressable
                type="button"
                onClick={() => void startGeneration(guideDays)}
                className="h-8 shrink-0 rounded-full bg-mint px-3 text-[11px] font-bold text-white"
              >
                重新生成
              </Pressable>
            </div>
          )}

          {guidePhase === 'error' && (
            <div className="mt-2">
              <p className="text-[11px] leading-relaxed text-coral">{guideError}</p>
              <Pressable
                type="button"
                onClick={() => void startGeneration(guideDays)}
                className="mt-1.5 h-8 rounded-full bg-mint px-3 text-[11px] font-bold text-white"
              >
                重试
              </Pressable>
            </div>
          )}
        </div>

        {/* 分享链接 */}
        <div className="mt-3">
          <p className="mb-1.5 text-[12px] font-bold text-ink">邀请链接</p>
          <div className="flex items-center gap-2 rounded-2xl bg-white p-2 pl-3">
            <span className="min-w-0 flex-1 truncate text-[12px] text-ink-soft">{shareUrl}</span>
            <Pressable
              type="button"
              onClick={handleCopy}
              className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-mint/15 px-3 text-xs font-bold text-mint-deep"
            >
              {copied ? <CheckIcon className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? '已复制' : '复制'}
            </Pressable>
          </div>
          <Pressable
            type="button"
            onClick={() => void handleSystemShare()}
            className="mt-2.5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-mint text-[15px] font-bold text-white shadow-[0_6px_16px_rgba(16,185,129,0.3)]"
          >
            <Share2 className="h-4 w-4" />
            分享给好友
          </Pressable>
          <Pressable
            type="button"
            onClick={() => void handlePoster()}
            disabled={posterBusy}
            className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-2xl bg-white text-[13px] font-bold text-ink disabled:opacity-50"
          >
            {posterBusy ? '生成中…' : '🖼️ 保存分享海报'}
          </Pressable>
        </div>

        {/* 次操作 */}
        <div className="mt-2.5 flex gap-2.5">
          <Pressable
            type="button"
            onClick={onEnterChat}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white text-[14px] font-bold text-mint-deep"
          >
            <MessagesSquare className="h-4 w-4" />
            进入群聊
          </Pressable>
          <Pressable
            type="button"
            onClick={onClose}
            className="flex h-11 flex-1 items-center justify-center rounded-2xl bg-white text-[14px] font-bold text-ink-soft"
          >
            查看行程
          </Pressable>
        </div>
      </div>
    </div>
  );
}
