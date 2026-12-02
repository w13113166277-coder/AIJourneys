'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Sparkles, CalendarDays, Wallet, Loader2, PenLine, Car, BedDouble, TriangleAlert, Heart, Square, Camera, ImagePlus, ClipboardList, RefreshCw, Check } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Markdown } from '@/components/guide/markdown';
import { generateGuideStream, generateGuidePlans, generateGuideOutline, guideFromImage, reviseGuide, saveGuide, ApiError, type GuidePlan, type GuidePlansResult } from '@/lib/api';
import { nextSaturday, toDateString } from '@/lib/geo';
import { chinaTodayStr } from '@/lib/date';
import { GUIDE_TAGS } from '@/lib/guide-tags';
import { GuidePlans } from '@/components/guide/guide-plans';
import { PublicToggle, compressImage } from '@/components/guide/guide-shared';
import { ChipPicker } from '@/components/common/chip-picker';
import type { CurrentUser, GeneratedGuide, PoiCard } from '@/lib/types';

/** 自定义模板点选预设：交通/住宿单选，注意事项/推荐理由多选 */
const TRANSPORT_OPTIONS = ['高铁', '地铁', '公交', '打车', '自驾', '步行', '骑行'];
const STAY_OPTIONS = ['经济型酒店', '舒适型酒店', '豪华型酒店', '民宿', '青旅', '当天往返'];
const TIPS_OPTIONS = ['注意防晒', '带伞防雨', '穿舒适的鞋', '提前预约门票', '带好身份证', '错峰出行', '防蚊虫'];
const REASON_OPTIONS = ['风景绝美', '美食众多', '人少清净', '拍照出片', '性价比高', '人文底蕴', '适合带娃'];

/** 点选项 + 补充明细拼成一个模板字段 */
function joinChipField(sel: string[], text: string): string | undefined {
  const parts = [...sel, text.trim()].filter(Boolean);
  return parts.length > 0 ? parts.join('，') : undefined;
}

const GEN_STAGES = [
  '正在理解你的出行需求…',
  '正在规划每日行程与路线…',
  '正在撰写专属攻略…',
  '正在优化交通与住宿建议…',
];

/** 流式生成首字前的阶段化提示：让约 2 秒的首字等待有进度感 */
function StagedGenerating() {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setStage((s) => (s + 1) % GEN_STAGES.length), 1500);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3">
      <Loader2 className="h-8 w-8 animate-spin text-mint" />
      <p key={stage} className="admin-fade text-sm font-semibold text-ink">
        {GEN_STAGES[stage]}
      </p>
      <p className="text-xs text-ink-soft">内容将实时呈现，无需等全部写完</p>
    </div>
  );
}

interface GuideSheetProps {
  open: boolean;
  poi: PoiCard | null;
  user: CurrentUser | null;
  onClose: () => void;
  onRequireLogin: () => void;
  onSaved: () => void;
}

type Phase = 'form' | 'outline' | 'generating' | 'result';
type SourceTab = 'ai' | 'image' | 'custom';

/**
 * 攻略创建：AI 生成（日期/天数/预算 → 生成 → 保存）或 自定义模板填写后保存
 */
export function GuideSheet({ open, poi, user, onClose, onRequireLogin, onSaved }: GuideSheetProps) {
  const [source, setSource] = useState<SourceTab>('ai');
  const [phase, setPhase] = useState<Phase>('form');
  const [travelDate, setTravelDate] = useState('');
  const [days, setDays] = useState(2);
  const [budget, setBudget] = useState('');
  /** 出行偏好标签（最多 3 个） */
  const [tags, setTags] = useState<string[]>([]);
  const [generated, setGenerated] = useState<GeneratedGuide | null>(null);
  const [saving, setSaving] = useState(false);
  /** 流式生成中的实时文本 */
  const [streamText, setStreamText] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const streamScrollRef = useRef<HTMLDivElement | null>(null);
  const pendingRef = useRef('');
  const flushTimerRef = useRef<number | null>(null);
  // 自定义模板字段
  const [customTitle, setCustomTitle] = useState('');
  const [dailyPlan, setDailyPlan] = useState('');
  const [transport, setTransport] = useState('');
  const [accommodation, setAccommodation] = useState('');
  const [tips, setTips] = useState('');
  const [reason, setReason] = useState('');
  // 自定义模板点选项（交通/住宿单选，注意/理由多选）
  const [transportSel, setTransportSel] = useState<string[]>([]);
  const [staySel, setStaySel] = useState<string[]>([]);
  const [tipsSel, setTipsSel] = useState<string[]>([]);
  const [reasonSel, setReasonSel] = useState<string[]>([]);
  /** 是否公开到攻略广场（默认公开） */
  const [isPublic, setIsPublic] = useState(true);
  /** 对话式修改（结果页自然语言调整） */
  const [reviseText, setReviseText] = useState('');
  const [revising, setRevising] = useState(false);
  /** 截图变行程：预览 / 识别中 / 错误 / 已预填标记 */
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [fromImage, setFromImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  /** 三方案对比模式（省钱/舒适/享受） */
  const [planMode, setPlanMode] = useState(false);
  const [plans, setPlans] = useState<GuidePlansResult | null>(null);
  const [plansBusy, setPlansBusy] = useState(false);
  /** 大纲先行模式（先确认每日大纲再展开全文） */
  const [outlineFirst, setOutlineFirst] = useState(false);
  const [outline, setOutline] = useState('');
  const [outlineBusy, setOutlineBusy] = useState(false);
  const [outlineNote, setOutlineNote] = useState('');
  const [outlineEditing, setOutlineEditing] = useState(false);

  // 打开时重置表单（默认下一个周六）；关闭时中止进行中的流式生成
  useEffect(() => {
    if (open) {
      setSource('ai');
      setPhase('form');
      setGenerated(null);
      setStreamText('');
      setTravelDate(toDateString(nextSaturday()));
      setDays(2);
      setBudget('');
      setTags([]);
      setCustomTitle('');
      setDailyPlan('');
      setTransport('');
      setAccommodation('');
      setTips('');
      setReason('');
      setTransportSel([]);
      setStaySel([]);
      setTipsSel([]);
      setReasonSel([]);
      setIsPublic(true);
      setReviseText('');
      setImagePreview(null);
      setRecognizing(false);
      setImageError(null);
      setFromImage(false);
      setPlanMode(false);
      setPlans(null);
      setPlansBusy(false);
      setOutlineFirst(false);
      setOutline('');
      setOutlineBusy(false);
      setOutlineNote('');
    } else {
      abortRef.current?.abort();
    }
  }, [open, poi?.id]);

  // 卸载时清理：中止生成 + 清空节流定时器
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (flushTimerRef.current != null) clearTimeout(flushTimerRef.current);
    };
  }, []);

  // 流式输出时跟随滚动到底部（用户上滑阅读时不打断）
  useEffect(() => {
    if (phase !== 'generating') return;
    const el = streamScrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [streamText, phase]);

  const budgetNum = useMemo(() => {
    const n = Number(budget);
    return budget.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
  }, [budget]);

  const runStream = async (outlineArg?: string): Promise<void> => {
    if (!poi || !travelDate) return;
    setPhase('generating');
    setStreamText('');
    pendingRef.current = '';
    const controller = new AbortController();
    abortRef.current = controller;
    // 增量片段 100ms 节流合并渲染，避免逐 token 重渲染 Markdown 造成卡顿
    const flush = (): void => {
      flushTimerRef.current = null;
      const t = pendingRef.current;
      pendingRef.current = '';
      if (t) setStreamText((v) => v + t);
    };
    try {
      const g = await generateGuideStream(
        {
          poi_id: poi.id,
          travel_date: travelDate,
          days,
          budget: budgetNum,
          tags: tags.length > 0 ? tags : undefined,
          outline: outlineArg || undefined,
        },
        (text) => {
          pendingRef.current += text;
          if (flushTimerRef.current == null) {
            flushTimerRef.current = window.setTimeout(flush, 100);
          }
        },
        controller.signal,
      );
      setGenerated(g);
      setPhase('result');
    } catch (err) {
      if (controller.signal.aborted) {
        setPhase(outlineArg ? 'outline' : 'form');
        return;
      }
      setPhase(outlineArg ? 'outline' : 'form');
      toast.error(err instanceof Error ? err.message : '生成失败，请再试一次');
    } finally {
      if (flushTimerRef.current != null) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingRef.current = '';
      abortRef.current = null;
    }
  };

  /** 大纲先行：快速产出每日大纲供确认 */
  const doOutline = async (note?: string): Promise<void> => {
    if (!poi || !travelDate || outlineBusy) return;
    setOutlineBusy(true);
    try {
      const { outline: md } = await generateGuideOutline({
        poi_id: poi.id,
        travel_date: travelDate,
        days,
        budget: budgetNum,
        tags: tags.length > 0 ? tags : undefined,
        note: note || undefined,
      });
      setOutline(md);
      setOutlineNote('');
      setOutlineEditing(false);
      setPhase('outline');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '大纲生成失败，请再试一次');
    } finally {
      setOutlineBusy(false);
    }
  };

  /** 生成入口：三方案 / 大纲先行 / 直接流式 三种路径分流 */
  const doGenerate = (): void => {
    if (planMode) {
      void doGeneratePlans();
    } else if (outlineFirst) {
      void doOutline();
    } else {
      void runStream();
    }
  };

  const handleClose = (): void => {
    abortRef.current?.abort();
    onClose();
  };

  /** 三方案对比生成（非流式，约 30-60 秒） */
  const doGeneratePlans = async (): Promise<void> => {
    if (!poi || !travelDate || plansBusy) return;
    setPlansBusy(true);
    setPlans(null);
    try {
      const res = await generateGuidePlans({
        poi_id: poi.id,
        travel_date: travelDate,
        days,
        budget: budgetNum,
        tags: tags.length > 0 ? tags : undefined,
      });
      setPlans(res);
      setPhase('result');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '三方案生成失败，请再试一次');
    } finally {
      setPlansBusy(false);
    }
  };

  /** 保存三方案中选中的那一档 */
  const doSavePlan = async (plan: GuidePlan): Promise<void> => {
    if (!plans) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setSaving(true);
    try {
      await saveGuide({
        poi_id: plans.poi_id,
        title: plan.title,
        source: 'ai',
        content: plan.markdown,
        travel_date: plans.travel_date,
        days: plans.days,
        budget: plans.budget,
        is_public: isPublic,
      });
      toast.success(`「${plan.label}」已保存到我的小背包 🎒`);
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireLogin();
      } else {
        toast.error(err instanceof Error ? err.message : '保存失败');
      }
    } finally {
      setSaving(false);
    }
  };

  /** 停止生成（中止上游流式请求，回到表单可重新生成） */
  const stopGeneration = (): void => {
    abortRef.current?.abort();
    toast.info('已停止生成，可调整参数后重新生成');
  };

  /** 对话式修改：自然语言指令局部重写攻略 */
  const doRevise = async (): Promise<void> => {
    const instruction = reviseText.trim();
    if (!instruction || !generated || revising) return;
    setRevising(true);
    try {
      const res = await reviseGuide(generated.markdown, instruction);
      setGenerated({ ...generated, title: res.title, markdown: res.markdown });
      setReviseText('');
      toast.success('攻略已按你的要求修改 ✨');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '修改失败，请稍后重试');
    } finally {
      setRevising(false);
    }
  };

  /** 截图变行程：选图 → 压缩 → qwen-vl 识别 → 预填自定义表单供核对保存 */
  const onPickImage = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !poi || recognizing) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setImageError(null);
    setRecognizing(true);
    try {
      const dataUrl = await compressImage(file);
      setImagePreview(dataUrl);
      const { template } = await guideFromImage(dataUrl, poi.name);
      setCustomTitle(template.title);
      setDays(Math.min(5, Math.max(1, template.days)));
      setDailyPlan(template.dailyPlan);
      setTransport(template.transport);
      setAccommodation(template.accommodation);
      setTips(template.tips);
      setReason(template.reason);
      setFromImage(true);
      setSource('custom');
      toast.success('识别完成，核对内容后即可保存 ✨');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '识别失败，请稍后重试';
      setImageError(msg);
      toast.error(msg);
    } finally {
      setRecognizing(false);
    }
  };

  const doSave = async (): Promise<void> => {
    if (!generated) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setSaving(true);
    try {
      await saveGuide({
        poi_id: generated.poi_id,
        title: generated.title,
        source: 'ai',
        content: generated.markdown,
        travel_date: generated.travel_date,
        days: generated.days,
        budget: generated.budget,
        is_public: isPublic,
      });
      toast.success('攻略已保存到我的小背包 🎒');
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireLogin();
      } else {
        toast.error(err instanceof Error ? err.message : '保存失败');
      }
    } finally {
      setSaving(false);
    }
  };

  const doSaveCustom = async (): Promise<void> => {
    if (!poi) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    if (!dailyPlan.trim()) {
      toast.error('请填写每日行程安排');
      return;
    }
    setSaving(true);
    try {
      await saveGuide({
        poi_id: poi.id,
        title: customTitle.trim() || `${poi.name}${days}日游玩攻略`,
        source: 'custom',
        template: {
          dailyPlan: dailyPlan.trim(),
          transport: joinChipField(transportSel, transport),
          accommodation: joinChipField(staySel, accommodation),
          tips: joinChipField(tipsSel, tips),
          reason: joinChipField(reasonSel, reason),
        },
        travel_date: travelDate || null,
        days,
        budget: budgetNum,
        is_public: isPublic,
      });
      toast.success('自定义攻略已保存 ✏️');
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireLogin();
      } else {
        toast.error(err instanceof Error ? err.message : '保存失败');
      }
    } finally {
      setSaving(false);
    }
  };

  const sheetTitle = source === 'ai' ? 'AI 旅行攻略' : source === 'image' ? '截图变行程' : '写一份攻略';

  return (
    <BottomSheet open={open} onClose={handleClose} title={sheetTitle} size="full">
      <div className="flex min-h-0 flex-1 flex-col px-5 pb-5">
        {/* 来源切换 */}
        {phase === 'form' && !plansBusy && (
          <div className="flex gap-1.5 pt-2">
            <button
              type="button"
              onClick={() => setSource('ai')}
              className={
                source === 'ai'
                  ? 'flex h-10 flex-1 items-center justify-center gap-1 rounded-full bg-mint text-[12px] font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                  : 'flex h-10 flex-1 items-center justify-center gap-1 rounded-full bg-white text-[12px] font-semibold text-ink-soft transition active:scale-95'
              }
            >
              <Sparkles className="h-3.5 w-3.5" /> AI 生成
            </button>
            <button
              type="button"
              onClick={() => setSource('image')}
              className={
                source === 'image'
                  ? 'flex h-10 flex-1 items-center justify-center gap-1 rounded-full bg-sky text-[12px] font-bold text-white shadow-[0_4px_12px_rgba(56,189,248,0.3)] transition active:scale-95'
                  : 'flex h-10 flex-1 items-center justify-center gap-1 rounded-full bg-white text-[12px] font-semibold text-ink-soft transition active:scale-95'
              }
            >
              <Camera className="h-3.5 w-3.5" /> 截图变行程
            </button>
            <button
              type="button"
              onClick={() => {
                setSource('custom');
                setFromImage(false);
              }}
              className={
                source === 'custom'
                  ? 'flex h-10 flex-1 items-center justify-center gap-1 rounded-full bg-sun text-[12px] font-bold text-white shadow-[0_4px_12px_rgba(245,158,11,0.3)] transition active:scale-95'
                  : 'flex h-10 flex-1 items-center justify-center gap-1 rounded-full bg-white text-[12px] font-semibold text-ink-soft transition active:scale-95'
              }
            >
              <PenLine className="h-3.5 w-3.5" /> 自己写
            </button>
          </div>
        )}

        {phase === 'form' && source === 'image' && poi && (
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto pt-4">
            <div className="rounded-2xl bg-white p-4">
              <p className="text-sm font-bold text-ink">{poi.name}</p>
              <p className="mt-0.5 text-xs text-ink-soft">{poi.city}{poi.address ? ` · ${poi.address}` : ''}</p>
            </div>

            <p className="text-xs leading-relaxed text-ink-soft">
              在别处看到心仪的行程？上传攻略帖子、行程单或笔记的截图，AI 会识别内容并转成可编辑的攻略，核对后一键保存。
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void onPickImage(e)}
            />
            <button
              type="button"
              disabled={recognizing}
              onClick={() => fileInputRef.current?.click()}
              className="relative flex min-h-[180px] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed border-sky/45 bg-sky/[0.06] p-4 transition active:scale-[0.99] disabled:opacity-80"
            >
              {imagePreview ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imagePreview} alt="行程截图预览" className="max-h-[260px] w-auto rounded-xl object-contain" />
                  {!recognizing && (
                    <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-sky shadow-sm">点击重新选择</span>
                  )}
                </>
              ) : (
                <>
                  <ImagePlus className="h-10 w-10 text-sky" strokeWidth={1.6} />
                  <span className="text-sm font-bold text-ink">选择行程截图</span>
                  <span className="text-[11px] text-ink-soft">支持 JPG / PNG / WebP，自动压缩上传</span>
                </>
              )}
              {recognizing && (
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/80 backdrop-blur-sm">
                  <Loader2 className="h-7 w-7 animate-spin text-sky" />
                  <span className="text-[13px] font-bold text-ink">AI 正在识别截图…</span>
                  <span className="text-[11px] text-ink-soft">约需 10-30 秒，请稍候</span>
                </span>
              )}
            </button>

            {imageError && (
              <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-xs leading-relaxed text-coral">{imageError}</p>
            )}

            <div className="rounded-2xl bg-white p-3.5 text-[11px] leading-relaxed text-ink-soft">
              <p className="mb-1 text-[12px] font-bold text-ink">💡 什么样的截图效果好？</p>
              <p>· 含「第几天 / 上午下午」等具体安排的行程单或攻略长图</p>
              <p>· 文字清晰、完整的笔记截图（可分多张多次识别）</p>
              <p>· 纯风景照或自拍无法识别出行程哦</p>
            </div>
            <p className="pb-2 text-center text-[11px] text-ink-soft/70">识别结果会填入「自己写」表单，可自由修改后保存</p>
          </div>
        )}

        {phase === 'form' && source === 'custom' && poi && (
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto pt-4">
            <div className="rounded-2xl bg-white p-4">
              <p className="text-sm font-bold text-ink">{poi.name}</p>
              <p className="mt-0.5 text-xs text-ink-soft">{poi.city}{poi.address ? ` · ${poi.address}` : ''}</p>
            </div>

            {fromImage && (
              <div className="flex items-center gap-2 rounded-2xl bg-sky/10 px-3.5 py-2.5 ring-1 ring-sky/25">
                <Camera className="h-4 w-4 shrink-0 text-sky" />
                <p className="text-[12px] leading-relaxed text-ink">
                  已由截图识别预填，请核对修改后保存；识别内容仅供参考
                </p>
              </div>
            )}

            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold text-ink">攻略标题</span>
              <input
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                maxLength={60}
                placeholder={`${poi.name}${days}日游玩攻略`}
                className="h-12 w-full rounded-2xl bg-white px-4 text-[15px] text-ink outline-none ring-mint/30 transition focus:ring-2"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                  <CalendarDays className="h-4 w-4 text-mint-deep" /> 出发日期
                </span>
                <input
                  type="date"
                  value={travelDate}
                  min={chinaTodayStr()}
                  onChange={(e) => setTravelDate(e.target.value)}
                  className="h-12 w-full rounded-2xl bg-white px-3 text-[14px] text-ink outline-none ring-mint/30 transition focus:ring-2"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                  <Wallet className="h-4 w-4 text-sun" /> 人均预算（元）
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="可不填"
                  className="h-12 w-full rounded-2xl bg-white px-3 text-[14px] text-ink outline-none ring-mint/30 transition focus:ring-2"
                />
              </label>
            </div>

            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-ink">行程天数</span>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={
                      days === d
                        ? 'h-11 flex-1 rounded-2xl bg-mint text-sm font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                        : 'h-11 flex-1 rounded-2xl bg-white text-sm font-semibold text-ink-soft transition active:scale-95'
                    }
                  >
                    {d} 天
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <CalendarDays className="h-4 w-4 text-mint-deep" /> 每日行程安排 <span className="text-coral">*</span>
              </span>
              <textarea
                value={dailyPlan}
                onChange={(e) => setDailyPlan(e.target.value)}
                rows={6}
                maxLength={20000}
                placeholder={'Day 1：上午抵达，下午逛……\nDay 2：早起看日出……'}
                className="w-full resize-none rounded-2xl bg-white px-4 py-3 text-[14px] leading-relaxed text-ink outline-none ring-mint/30 transition focus:ring-2"
              />
            </label>

            <div>
              <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <Car className="h-4 w-4 text-sky" /> 交通方式（点选，可不填）
              </span>
              <ChipPicker options={TRANSPORT_OPTIONS} selected={transportSel} onChange={setTransportSel} />
              <textarea
                value={transport}
                onChange={(e) => setTransport(e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="补充明细（可选），如高铁到杭州东站，再打车 30 分钟…"
                aria-label="交通方式补充"
                className="mt-2 w-full resize-none rounded-2xl bg-white px-4 py-3 text-[14px] text-ink outline-none ring-mint/30 transition focus:ring-2"
              />
            </div>

            <div>
              <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <BedDouble className="h-4 w-4 text-mint-deep" /> 住宿建议（点选，可不填）
              </span>
              <ChipPicker options={STAY_OPTIONS} selected={staySel} onChange={setStaySel} />
              <textarea
                value={accommodation}
                onChange={(e) => setAccommodation(e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="补充明细（可选），如推荐住在景区附近…"
                aria-label="住宿建议补充"
                className="mt-2 w-full resize-none rounded-2xl bg-white px-4 py-3 text-[14px] text-ink outline-none ring-mint/30 transition focus:ring-2"
              />
            </div>

            <div>
              <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <TriangleAlert className="h-4 w-4 text-sun" /> 注意事项（多选，可不填）
              </span>
              <ChipPicker options={TIPS_OPTIONS} selected={tipsSel} onChange={setTipsSel} multiple />
              <textarea
                value={tips}
                onChange={(e) => setTips(e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="补充其他注意事项（可选）…"
                aria-label="注意事项补充"
                className="mt-2 w-full resize-none rounded-2xl bg-white px-4 py-3 text-[14px] text-ink outline-none ring-mint/30 transition focus:ring-2"
              />
            </div>

            <div>
              <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <Heart className="h-4 w-4 text-coral" /> 推荐理由（多选，可不填）
              </span>
              <ChipPicker options={REASON_OPTIONS} selected={reasonSel} onChange={setReasonSel} multiple />
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="补充其他推荐理由（可选）…"
                aria-label="推荐理由补充"
                className="mt-2 w-full resize-none rounded-2xl bg-white px-4 py-3 text-[14px] text-ink outline-none ring-mint/30 transition focus:ring-2"
              />
            </div>

            <PublicToggle checked={isPublic} onChange={setIsPublic} />
            <button
              type="button"
              onClick={() => void doSaveCustom()}
              disabled={saving || !dailyPlan.trim()}
              className="mt-1 flex h-12 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-sun to-[#F97316] text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(245,158,11,0.35)] transition active:scale-[0.97] disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenLine className="h-4 w-4" />}
              {saving ? '保存中…' : user ? '保存我的攻略' : '登录后保存'}
            </button>
            <p className="pb-2 text-center text-[11px] text-ink-soft/70">保存后可在游玩点详情页展示，也可用于发起旅行</p>
          </div>
        )}

        {phase === 'form' && plansBusy && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 pt-3">
            <Loader2 className="h-9 w-9 animate-spin text-mint" />
            <p className="text-sm font-bold text-ink">AI 正在规划三档方案…</p>
            <p className="max-w-[260px] text-center text-xs leading-relaxed text-ink-soft">
              省钱 / 舒适 / 享受三档完整攻略 + 对比表与推荐，约需 30-60 秒，请稍候
            </p>
          </div>
        )}

        {phase === 'form' && source === 'ai' && poi && !plansBusy && (
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto pt-4">
            <div className="rounded-2xl bg-white p-4">
              <p className="text-sm font-bold text-ink">{poi.name}</p>
              <p className="mt-0.5 text-xs text-ink-soft">{poi.city}{poi.address ? ` · ${poi.address}` : ''}</p>
            </div>

            <div className="flex gap-1.5 rounded-full bg-ink/[0.05] p-1">
              <button
                type="button"
                onClick={() => setPlanMode(false)}
                className={
                  !planMode
                    ? 'h-9 flex-1 rounded-full bg-white text-[12px] font-bold text-mint-deep shadow-sm transition active:scale-95'
                    : 'h-9 flex-1 rounded-full text-[12px] font-semibold text-ink-soft transition active:scale-95'
                }
              >
                ✍️ 单方案·边写边看
              </button>
              <button
                type="button"
                onClick={() => setPlanMode(true)}
                className={
                  planMode
                    ? 'h-9 flex-1 rounded-full bg-white text-[12px] font-bold text-mint-deep shadow-sm transition active:scale-95'
                    : 'h-9 flex-1 rounded-full text-[12px] font-semibold text-ink-soft transition active:scale-95'
                }
              >
                ⚖️ 三方案对比
              </button>
            </div>

            {!planMode && (
              <button
                type="button"
                onClick={() => setOutlineFirst((v) => !v)}
                className="flex items-center justify-between rounded-2xl bg-white px-4 py-2.5"
              >
                <span className="flex flex-col items-start">
                  <span className="text-[13px] font-semibold text-ink">📋 大纲先行</span>
                  <span className="text-[11px] text-ink-soft/70">先确认每日大纲，再展开全文，避免返工</span>
                </span>
                <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${outlineFirst ? 'bg-mint' : 'bg-ink/15'}`}>
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${outlineFirst ? 'left-[22px]' : 'left-0.5'}`} />
                </span>
              </button>
            )}

            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <CalendarDays className="h-4 w-4 text-mint-deep" /> 出发日期
              </span>
              <input
                type="date"
                value={travelDate}
                min={chinaTodayStr()}
                onChange={(e) => setTravelDate(e.target.value)}
                className="h-12 w-full rounded-2xl bg-white px-4 text-[15px] text-ink outline-none ring-mint/30 transition focus:ring-2"
              />
            </label>

            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-ink">游玩天数</span>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={
                      days === d
                        ? 'h-11 flex-1 rounded-2xl bg-mint text-sm font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                        : 'h-11 flex-1 rounded-2xl bg-white text-sm font-semibold text-ink-soft transition active:scale-95'
                    }
                  >
                    {d} 天
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-ink">出行场景（最多 3 个，可不选）</span>
              <div className="flex flex-wrap gap-2">
                {GUIDE_TAGS.map((t) => {
                  const active = tags.includes(t.key);
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() =>
                        setTags((cur) =>
                          active ? cur.filter((k) => k !== t.key) : cur.length >= 3 ? cur : [...cur, t.key],
                        )
                      }
                      className={
                        active
                          ? 'flex h-9 items-center gap-1 rounded-full bg-mint px-3 text-[12px] font-bold text-white shadow-[0_3px_10px_rgba(16,185,129,0.3)] transition active:scale-95'
                          : 'flex h-9 items-center gap-1 rounded-full bg-white px-3 text-[12px] font-semibold text-ink-soft transition active:scale-95'
                      }
                    >
                      <span>{t.emoji}</span> {t.label}
                    </button>
                  );
                })}
              </div>
              {tags.length > 0 && (
                <div className="mt-2 space-y-1 rounded-2xl bg-mint/[0.07] px-3.5 py-2.5 ring-1 ring-mint/20">
                  {GUIDE_TAGS.filter((t) => tags.includes(t.key)).map((t) => (
                    <p key={t.key} className="text-[11px] leading-relaxed text-ink-soft">
                      <span className="font-bold text-mint-deep">{t.emoji} {t.label}</span> · {t.hint}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <Wallet className="h-4 w-4 text-sun" /> 人均预算（元，可不填）
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="例如 1500"
                className="h-12 w-full rounded-2xl bg-white px-4 text-[15px] text-ink outline-none ring-mint/30 transition focus:ring-2"
              />
            </label>

            <button
              type="button"
              onClick={() => doGenerate()}
              disabled={!travelDate || plansBusy || outlineBusy}
              className="mt-2 flex h-12 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-mint to-mint-deep text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition active:scale-[0.97] disabled:opacity-50"
            >
              {plansBusy || outlineBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {plansBusy ? 'AI 正在对比三档方案…' : outlineBusy ? 'AI 正在拟大纲…' : planMode ? '生成三方案对比' : outlineFirst ? '先拟每日大纲' : '生成专属攻略'}
            </button>
            <p className="pb-2 text-center text-[11px] text-ink-soft/70">
              {planMode
                ? '一次产出省钱/舒适/享受三档 + 对比表与推荐，约需 30-60 秒'
                : outlineFirst
                  ? '先快速拟一份每日大纲，确认后再流式展开全文，避免返工'
                  : 'AI 根据目的地、日期与预算实时撰写行程，生成中即可阅读'}
            </p>
          </div>
        )}

        {phase === 'outline' && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 pt-3">
            <div className="flex shrink-0 items-center gap-2 rounded-2xl bg-sky/10 px-4 py-2.5">
              <ClipboardList className="h-4 w-4 text-sky" />
              <p className="min-w-0 flex-1 text-[13px] font-semibold text-ink">每日大纲已拟好，可直接编辑后展开全文</p>
              <button
                type="button"
                onClick={() => setOutlineEditing((v) => !v)}
                disabled={outlineBusy}
                className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-white px-2.5 text-[11px] font-bold text-sky transition active:scale-95 disabled:opacity-50"
              >
                {outlineEditing ? <Check className="h-3 w-3" /> : <PenLine className="h-3 w-3" />}
                {outlineEditing ? '完成' : '编辑'}
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl bg-white p-4">
              {outlineBusy ? (
                <div className="flex flex-col items-center justify-center gap-2 py-10">
                  <Loader2 className="h-7 w-7 animate-spin text-sky" />
                  <p className="text-xs text-ink-soft">AI 正在调整大纲…</p>
                </div>
              ) : outlineEditing ? (
                <textarea
                  value={outline}
                  onChange={(e) => setOutline(e.target.value)}
                  placeholder="在此编辑每日大纲（支持 Markdown）…"
                  className="h-full min-h-[240px] w-full resize-none bg-transparent text-[13px] leading-relaxed text-ink outline-none"
                />
              ) : (
                <Markdown text={outline} />
              )}
            </div>
            <div className="shrink-0">
              <div className="mb-3 flex items-center gap-2">
                <input
                  value={outlineNote}
                  onChange={(e) => setOutlineNote(e.target.value)}
                  maxLength={300}
                  disabled={outlineBusy}
                  placeholder="想调整大纲？如：第二天别安排爬山"
                  className="h-11 min-w-0 flex-1 rounded-full bg-white px-4 text-[13px] text-ink outline-none ring-sky/30 transition focus:ring-2 disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => void doOutline(outlineNote.trim())}
                  disabled={!outlineNote.trim() || outlineBusy}
                  className="flex h-11 shrink-0 items-center gap-1 rounded-full bg-sky px-4 text-[13px] font-bold text-white shadow-[0_4px_12px_rgba(56,189,248,0.35)] transition active:scale-95 disabled:opacity-40"
                >
                  {outlineBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  重拟
                </button>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setPhase('form')}
                  className="h-12 flex-1 rounded-full bg-white text-sm font-semibold text-ink-soft transition active:scale-[0.97]"
                >
                  返回修改
                </button>
                <button
                  type="button"
                  onClick={() => void runStream(outline)}
                  disabled={outlineBusy || !outline}
                  className="h-12 flex-[2] rounded-full bg-gradient-to-r from-mint to-mint-deep text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition active:scale-[0.97] disabled:opacity-50"
                >
                  确认，生成全文
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'generating' && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 pt-3">
            <div className="flex shrink-0 items-center gap-2 rounded-2xl bg-mint/10 px-4 py-2.5">
              <Loader2 className="h-4 w-4 animate-spin text-mint-deep" />
              <p className="min-w-0 flex-1 text-[13px] font-semibold text-mint-deep">AI 正在实时撰写攻略，边写边看…</p>
              <button
                type="button"
                onClick={stopGeneration}
                className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-3 text-[12px] font-bold text-coral shadow-sm transition active:scale-95"
              >
                <Square className="h-3 w-3 fill-current" /> 停止
              </button>
            </div>
            {streamText ? (
              <div ref={streamScrollRef} className="min-h-0 flex-1 overflow-y-auto rounded-2xl bg-white p-4">
                <Markdown text={streamText} />
              </div>
            ) : (
              <StagedGenerating />
            )}
          </div>
        )}

        {phase === 'result' && plans && (
          <GuidePlans
            result={plans}
            saving={saving}
            user={user}
            isPublic={isPublic}
            onTogglePublic={setIsPublic}
            onSave={(p) => void doSavePlan(p)}
            onBack={() => {
              setPlans(null);
              setPhase('form');
            }}
          />
        )}

        {phase === 'result' && !plans && generated && (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl bg-white p-4">
              <h2 className="mb-3 text-base font-bold text-ink">{generated.title}</h2>
              <Markdown text={generated.markdown} />
            </div>
            <div className="shrink-0 pt-4">
              {/* 对话式修改：自然语言调整攻略 */}
              <div className="mb-3 flex items-center gap-2">
                <input
                  value={reviseText}
                  onChange={(e) => setReviseText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void doRevise();
                    }
                  }}
                  maxLength={300}
                  disabled={revising}
                  placeholder="想让 AI 怎么改？如：第二天轻松一点"
                  className="h-11 min-w-0 flex-1 rounded-full bg-white px-4 text-[13px] text-ink outline-none ring-mint/30 transition focus:ring-2 disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => void doRevise()}
                  disabled={!reviseText.trim() || revising}
                  className="flex h-11 shrink-0 items-center gap-1 rounded-full bg-sky px-4 text-[13px] font-bold text-white shadow-[0_4px_12px_rgba(56,189,248,0.35)] transition active:scale-95 disabled:opacity-40"
                >
                  {revising ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {revising ? '修改中…' : '修改'}
                </button>
              </div>
              <PublicToggle checked={isPublic} onChange={setIsPublic} className="mb-3" />
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setPhase('form')}
                  className="h-12 flex-1 rounded-full bg-white text-sm font-semibold text-ink-soft transition active:scale-[0.97]"
                >
                  重新生成
                </button>
                <button
                  type="button"
                  onClick={() => void doSave()}
                  disabled={saving}
                  className="h-12 flex-[2] rounded-full bg-gradient-to-r from-mint to-mint-deep text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition active:scale-[0.97] disabled:opacity-50"
                >
                  {saving ? '保存中…' : user ? '保存攻略' : '登录后保存'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
