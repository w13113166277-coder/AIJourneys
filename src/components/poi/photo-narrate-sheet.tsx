'use client';

/**
 * 拍照 AI 讲解（行中场景）：在游玩点拍一张照片 → qwen-vl 识别主体 → 史实/传说/观赏贴士
 * 入口：游玩点详情底部 CTA「讲解」
 */
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Camera, Loader2, RefreshCw, Send, Sparkles } from 'lucide-react';
import { askPoiNarration, narratePoiPhoto } from '@/lib/api';
import type { NarrateTurn } from '@/lib/api';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Markdown } from '@/components/guide/markdown';
import { compressImage } from '@/components/guide/guide-shared';
import type { CurrentUser, PoiDetail } from '@/lib/types';

const QUICK_QUESTIONS = ['它建于哪个朝代？', '有什么传说故事？', '最佳拍照角度在哪？', '附近还有什么值得看？'];

export function PhotoNarrateSheet({ open, poi, user, onClose, onRequireLogin }: {
  open: boolean;
  poi: PoiDetail | null;
  user: CurrentUser | null;
  onClose: () => void;
  onRequireLogin: () => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [thread, setThread] = useState<NarrateTurn[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = (): void => {
    setPreview(null);
    setMarkdown(null);
    setError(null);
    setBusy(false);
    setThread([]);
    setQuestion('');
    setAsking(false);
  };

  const onPick = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setMarkdown(null);
    setThread([]);
    try {
      const dataUrl = await compressImage(file);
      setPreview(dataUrl);
      if (!user) {
        onRequireLogin();
        return;
      }
      if (!poi) return;
      setBusy(true);
      try {
        const res = await narratePoiPhoto(poi.id, dataUrl);
        setMarkdown(res.markdown);
      } catch (err) {
        setError(err instanceof Error ? err.message : '讲解生成失败');
      } finally {
        setBusy(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片读取失败');
    }
  };

  const doAsk = async (text?: string): Promise<void> => {
    const q = (text ?? question).trim();
    if (!q || asking || !poi || !markdown) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setQuestion('');
    setError(null);
    const history = thread.slice(-6);
    setThread((cur) => [...cur, { role: 'user', content: q }]);
    setAsking(true);
    try {
      const res = await askPoiNarration(poi.id, q, markdown, history);
      setThread((cur) => [...cur, { role: 'assistant', content: res.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : '追问失败，请稍后重试');
      setThread((cur) => cur.slice(0, -1));
    } finally {
      setAsking(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={`拍照讲解 · ${poi?.name ?? ''}`} size="full">
      <div className="space-y-3 pb-4">
        <p className="text-[12px] leading-relaxed text-ink-soft">
          在「{poi?.name ?? '景点'}」拍一张照片（建筑/风景/文物/美食），AI 识别你拍到的内容，讲讲背后的史实与传说。史实与传说会明确区分。
        </p>

        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void onPick(e)} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex min-h-[120px] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed border-sky/40 bg-sky/5 p-3 transition active:scale-[0.99]"
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="照片预览" className="max-h-[220px] w-auto rounded-xl object-contain" />
          ) : (
            <>
              <Camera className="h-9 w-9 text-sky" strokeWidth={1.6} />
              <span className="text-sm font-bold text-ink">拍照 / 选择照片</span>
              <span className="text-[11px] text-ink-soft">JPEG·PNG·WebP，自动压缩</span>
            </>
          )}
        </button>

        {busy && (
          <div className="flex items-center justify-center gap-2 rounded-2xl bg-white py-4 text-sm font-bold text-mint-deep shadow-sm">
            <Loader2 className="h-4 w-4 animate-spin" /> AI 正在识别并撰写讲解…
          </div>
        )}
        {error && <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-xs leading-relaxed text-coral">{error}</p>}

        {markdown && (
          <>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <Markdown text={markdown} />
            </div>

            {/* 现场追问对话线程 */}
            {thread.length > 0 && (
              <div className="space-y-2.5">
                {thread.map((t, i) =>
                  t.role === 'user' ? (
                    <div key={i} className="flex justify-end">
                      <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-mint px-3.5 py-2 text-[13px] leading-relaxed text-ink shadow-sm">
                        {t.content}
                      </p>
                    </div>
                  ) : (
                    <div key={i} className="flex justify-start">
                      <div className="max-w-[92%] rounded-2xl rounded-bl-sm bg-white px-3.5 py-2.5 shadow-sm">
                        <Markdown text={t.content} />
                      </div>
                    </div>
                  ),
                )}
                {asking && (
                  <div className="flex items-center gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-[12px] font-semibold text-mint-deep shadow-sm">
                    <Sparkles className="h-3.5 w-3.5 animate-pulse" /> 导游正在回答…
                  </div>
                )}
              </div>
            )}

            {/* 追问输入 */}
            <div className="rounded-2xl bg-white p-3 shadow-sm">
              <p className="mb-2 text-[12px] font-bold text-ink">💬 现场追问</p>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {QUICK_QUESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={asking}
                    onClick={() => void doAsk(s)}
                    className="rounded-full bg-sky/10 px-2.5 py-1 text-[11px] font-semibold text-sky-700 transition active:scale-95 disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void doAsk();
                }}
              >
                <input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={300}
                  placeholder="接着问，如：这座塔有什么典故？"
                  className="h-10 min-w-0 flex-1 rounded-full bg-ink/[0.05] px-4 text-[13px] text-ink outline-none placeholder:text-ink/35 focus:bg-sky/10"
                />
                <button
                  type="submit"
                  disabled={asking || !question.trim()}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky text-white shadow-sm transition active:scale-95 disabled:opacity-40"
                  aria-label="发送追问"
                >
                  {asking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </form>
            </div>

            <button
              type="button"
              onClick={reset}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-ink/[0.05] text-sm font-bold text-ink transition active:scale-[0.98]"
            >
              <RefreshCw className="h-4 w-4" /> 再拍一张
            </button>
          </>
        )}
      </div>
    </BottomSheet>
  );
}