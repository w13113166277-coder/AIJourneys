'use client';

/**
 * AI 旅行管家：多轮对话收敛出行参数 → 确认 spec → 流式生成攻略 → 保存
 * 入口：攻略 Tab 顶部「AI 旅行管家」横幅
 */
import { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, MapPin, RefreshCw, Send, Sparkles, Square, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { generateGuideStream, planChat, saveGuide, type PlanSpec, type PlanTurn } from '@/lib/api';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Markdown } from '@/components/guide/markdown';
import { PublicToggle } from '@/components/guide/guide-shared';
import { GUIDE_TAGS } from '@/lib/guide-tags';
import type { CurrentUser, GeneratedGuide } from '@/lib/types';
import { cn } from '@/lib/utils';
import { chinaDateAfter } from '@/lib/date';

const WELCOME: PlanTurn = {
  role: 'assistant',
  content: '你好！我是你的 AI 旅行管家 🧳 想去哪里玩、玩几天？告诉我你的想法，我来帮你把行程规划好。',
};
const STARTERS = ['想去杭州玩 2 天', '海边度假 3 天，喜欢拍照', '带娃亲子游，节奏慢一点'];

function defaultDate(): string {
  return chinaDateAfter(7);
}

export function PlanChatSheet({ open, user, onClose, onRequireLogin, onSaved }: {
  open: boolean;
  user: CurrentUser | null;
  onClose: () => void;
  onRequireLogin: () => void;
  onSaved: () => void;
}) {
  const [thread, setThread] = useState<PlanTurn[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [spec, setSpec] = useState<PlanSpec | null>(null);
  const [phase, setPhase] = useState<'chat' | 'generating' | 'result'>('chat');
  const [streamText, setStreamText] = useState('');
  const [genResult, setGenResult] = useState<GeneratedGuide | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setThread([WELCOME]);
      setInput('');
      setAsking(false);
      setSpec(null);
      setPhase('chat');
      setStreamText('');
      setGenResult(null);
      setError(null);
      setSaving(false);
    }
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [thread, asking, spec, streamText]);

  const doSend = async (text?: string): Promise<void> => {
    const q = (text ?? input).trim();
    if (!q || asking || phase !== 'chat') return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setInput('');
    setError(null);
    const next: PlanTurn[] = [...thread, { role: 'user', content: q }];
    setThread(next);
    setAsking(true);
    try {
      const res = await planChat(next.slice(-20));
      setThread((cur) => [...cur, { role: 'assistant', content: res.reply }]);
      if (res.ready && res.spec) setSpec(res.spec);
    } catch (err) {
      setError(err instanceof Error ? err.message : '管家回复失败，请重试');
      setThread((cur) => cur.slice(0, -1));
    } finally {
      setAsking(false);
    }
  };

  const doGenerate = async (): Promise<void> => {
    if (!spec || phase === 'generating') return;
    setPhase('generating');
    setStreamText('');
    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await generateGuideStream(
        {
          poi_id: spec.poi_id,
          travel_date: spec.travel_date ?? defaultDate(),
          days: spec.days,
          budget: spec.budget,
          tags: spec.tags.length ? spec.tags : undefined,
        },
        (delta) => setStreamText((prev) => prev + delta),
        controller.signal,
      );
      setGenResult(res);
      setPhase('result');
    } catch (err) {
      if (controller.signal.aborted) {
        setPhase('chat');
      } else {
        setError(err instanceof Error ? err.message : '攻略生成失败，请重试');
        setPhase('chat');
      }
    } finally {
      abortRef.current = null;
    }
  };

  const doStop = (): void => {
    abortRef.current?.abort();
  };

  const doSave = async (): Promise<void> => {
    if (!genResult || saving) return;
    setSaving(true);
    try {
      await saveGuide({
        poi_id: genResult.poi_id,
        title: genResult.title,
        content: genResult.markdown,
        source: 'ai',
        days: genResult.days,
        budget: genResult.budget,
        travel_date: genResult.travel_date,
        is_public: isPublic,
      });
      toast.success('攻略已保存');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="AI 旅行管家" size="full">
      <div className="space-y-3 pb-4">
        {phase === 'result' && genResult ? (
          <>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <Markdown text={genResult.markdown} />
            </div>
            <PublicToggle checked={isPublic} onChange={setIsPublic} />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setGenResult(null);
                  setStreamText('');
                  setPhase('chat');
                }}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-ink/[0.05] text-sm font-bold text-ink transition active:scale-[0.98]"
              >
                <RefreshCw className="h-4 w-4" /> 继续调整
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void doSave()}
                className="flex h-11 flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-mint text-sm font-bold text-ink shadow-mint transition active:scale-[0.98] disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                保存攻略
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-[12px] leading-relaxed text-ink-soft">
              像聊天一样告诉管家你的想法，它会问清目的地、天数与偏好，收敛后一键生成个性化攻略。
            </p>

            {/* 对话线程 */}
            <div className="max-h-[42vh] space-y-2.5 overflow-y-auto rounded-2xl bg-cream/60 p-3">
              {thread.map((t, i) =>
                t.role === 'user' ? (
                  <div key={i} className="flex justify-end">
                    <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-mint px-3.5 py-2 text-[13px] leading-relaxed text-ink shadow-sm">
                      {t.content}
                    </p>
                  </div>
                ) : (
                  <div key={i} className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-mint to-sky text-white">
                      <Bot className="h-3.5 w-3.5" />
                    </span>
                    <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-white px-3.5 py-2.5 text-[13px] leading-relaxed text-ink shadow-sm">
                      {t.content}
                    </div>
                  </div>
                ),
              )}
              {asking && (
                <div className="flex items-center gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-[12px] font-semibold text-mint-deep shadow-sm">
                  <Sparkles className="h-3.5 w-3.5 animate-pulse" /> 管家正在思考…
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {error && <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-xs leading-relaxed text-coral">{error}</p>}

            {/* 生成中：流式预览 */}
            {phase === 'generating' && (
              <div className="space-y-2">
                <div className="max-h-[40vh] overflow-y-auto rounded-2xl bg-white p-4 shadow-sm">
                  {streamText ? <Markdown text={streamText} /> : (
                    <p className="flex items-center gap-2 text-sm font-bold text-mint-deep">
                      <Loader2 className="h-4 w-4 animate-spin" /> 管家正在为你撰写攻略…
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={doStop}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl bg-coral/10 text-sm font-bold text-coral transition active:scale-[0.98]"
                >
                  <Square className="h-3.5 w-3.5" /> 停止生成
                </button>
              </div>
            )}

            {/* 收敛就绪：spec 确认卡 */}
            {phase === 'chat' && spec && (
              <div className="rounded-2xl bg-gradient-to-br from-mint/12 to-sky/12 p-3">
                <p className="flex items-center gap-1.5 text-[13px] font-extrabold text-ink">
                  <Wand2 className="h-4 w-4 text-mint-deep" /> 行程已就绪
                </p>
                <div className="mt-2 space-y-1 text-[12px] text-ink-soft">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-mint-deep" />
                    <span className="font-bold text-ink">{spec.poi_name}</span>（{spec.city}）
                  </p>
                  <p>📅 {spec.days} 天 · {spec.travel_date ?? '日期待定（默认一周后）'}</p>
                  <p>💰 {spec.budget != null ? `人均 ¥${spec.budget}` : '预算不限'}</p>
                  {spec.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {spec.tags.map((k) => {
                        const t = GUIDE_TAGS.find((x) => x.key === k);
                        return t ? (
                          <span key={k} className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold text-mint-deep">
                            {t.emoji} {t.label}
                          </span>
                        ) : null;
                      })}
                    </div>
                  )}
                </div>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSpec(null)}
                    className="flex h-10 flex-1 items-center justify-center rounded-2xl bg-white text-[12px] font-bold text-ink-soft shadow-sm transition active:scale-[0.98]"
                  >
                    继续调整
                  </button>
                  <button
                    type="button"
                    onClick={() => void doGenerate()}
                    className="flex h-10 flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-mint text-[13px] font-bold text-ink shadow-mint transition active:scale-[0.98]"
                  >
                    <Sparkles className="h-4 w-4" /> 开始生成攻略
                  </button>
                </div>
              </div>
            )}

            {/* 输入区 */}
            {phase === 'chat' && !spec && (
              <div className="rounded-2xl bg-white p-3 shadow-sm">
                {thread.length <= 1 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {STARTERS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={asking}
                        onClick={() => void doSend(s)}
                        className="rounded-full bg-mint/10 px-2.5 py-1 text-[11px] font-semibold text-mint-deep transition active:scale-95 disabled:opacity-50"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void doSend();
                  }}
                >
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    maxLength={500}
                    placeholder="说说你的旅行想法…"
                    className="h-10 min-w-0 flex-1 rounded-full bg-ink/[0.05] px-4 text-[13px] text-ink outline-none placeholder:text-ink/35 focus:bg-mint/10"
                  />
                  <button
                    type="submit"
                    disabled={asking || !input.trim()}
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mint text-white shadow-sm transition active:scale-95 disabled:opacity-40',
                    )}
                    aria-label="发送"
                  >
                    {asking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </button>
                </form>
              </div>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  );
}