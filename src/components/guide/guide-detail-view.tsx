'use client';

/**
 * 攻略全屏详情页（从首页/攻略 Tab/我的攻略/分享链接进入）
 * - 头部：返回、标题；右上角分享（复制 ?guide= 链接）
 * - 元信息：来源徽章（AI/自定义）、评分、作者、地点天数预算
 * - 互动栏：点赞（❤️ toggle）/ 评论数
 * - 评论区：层级回复（顶层+子回复），登录可发；评论作者/攻略作者可删
 * - 作者可见「编辑」入口
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Heart, History, ImageDown, Link2, Loader2, MapPin, MessageCircle, Pencil, RotateCcw, Send, Siren, Sparkles, Star, Stethoscope, Trash2, User, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { checkupGuide, deleteGuideComment, fetchGuide, fetchGuideComments, fetchGuideVersions, likeGuide, postGuideComment, restoreGuideVersion, reviseMyGuide, unlikeGuide } from '@/lib/api';
import type { GuideCheckupResult, GuideComment, GuideVersionItem } from '@/lib/api';
import { PullToRefresh } from '@/components/common/pull-to-refresh';
import { ErrorState, ListSkeleton } from '@/components/common/states';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { EditGuideSheet } from '@/components/me/edit-guide-sheet';
import { GuideReplanSheet } from '@/components/guide/guide-replan-sheet';
import { Markdown } from '@/components/guide/markdown';
import { ShareToChatSheet } from '@/components/chat/share-to-chat-sheet';
import { UserAvatar } from '@/components/user/user-avatar';
import { shareLink, shareResultToast, applyShareTitle } from '@/lib/share';
import { downloadGuidePoster } from '@/lib/guide-poster';
import { buildGuideCardMessage } from '@/lib/chat-cards';
import { formatDateCN } from '@/lib/geo';
import { cn } from '@/lib/utils';
import type { CurrentUser, GuideDetail } from '@/lib/types';

export function GuideDetailView({ guideId, user, onBack, onChanged, onRequireLogin, autoEdit = false }: {
  guideId: number;
  user: CurrentUser | null;
  onBack: () => void;
  onChanged: () => void;
  onRequireLogin: () => void;
  /** 打开后自动进入编辑面板（发起旅行自动生成攻略后的「编辑攻略」入口） */
  autoEdit?: boolean;
}) {
  const [guide, setGuide] = useState<GuideDetail | null>(null);
  const [error, setError] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [likeBusy, setLikeBusy] = useState(false);
  const [comments, setComments] = useState<GuideComment[] | null>(null);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<GuideComment | null>(null);
  const [sending, setSending] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [checkup, setCheckup] = useState<GuideCheckupResult | null>(null);
  const [checkupBusy, setCheckupBusy] = useState(false);
  const [reviseOpen, setReviseOpen] = useState(false);
  const [reviseText, setReviseText] = useState('');
  const [reviseBusy, setReviseBusy] = useState(false);
  const [replanOpen, setReplanOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<GuideVersionItem[] | null>(null);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** autoEdit 只触发一次（加载完成且为作者时自动打开编辑面板） */
  const autoEditDoneRef = useRef(false);
  /** 未登录时挂起的动作，登录成功后自动续做 */
  const pendingActionRef = useRef<'like' | 'comment' | 'checkup' | null>(null);

  const load = useCallback(() => {
    setError(false);
    fetchGuide(guideId)
      .then((res) => {
        setGuide(res.guide);
        setLiked(Boolean(res.guide.liked));
        setLikeCount(res.guide.like_count);
      })
      .catch(() => setError(true));
    fetchGuideComments(guideId)
      .then((res) => setComments(res.items))
      .catch(() => setComments([]));
  }, [guideId]);

  useEffect(() => {
    setGuide(null);
    setComments(null);
    load();
  }, [load]);

  // 打开期间页面标题设为「攻略名 · AI旅行」：微信转发卡片读取页面 title
  useEffect(() => {
    if (guide) applyShareTitle(guide.title);
    else applyShareTitle(null);
    return () => applyShareTitle(null);
  }, [guide]);

  // 发起旅行自动生成攻略后「编辑攻略」入口：加载完成且为作者时直达编辑面板
  useEffect(() => {
    if (autoEdit && !autoEditDoneRef.current && guide && user && guide.author && user.id === guide.author.id) {
      autoEditDoneRef.current = true;
      setEditOpen(true);
    }
  }, [autoEdit, guide, user]);

  const doLike = useCallback(async (): Promise<void> => {
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      const res = liked ? await unlikeGuide(guideId) : await likeGuide(guideId);
      setLiked(res.liked);
      setLikeCount(res.like_count);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '操作失败');
    } finally {
      setLikeBusy(false);
    }
  }, [guideId, liked, likeBusy]);

  /** AI 攻略体检（健康分/问题/建议） */
  const doCheckup = useCallback(async (): Promise<void> => {
    if (checkupBusy || !guide) return;
    setCheckupBusy(true);
    try {
      const res = await checkupGuide(guide.id);
      setCheckup(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '体检失败，请稍后重试');
    } finally {
      setCheckupBusy(false);
    }
  }, [checkupBusy, guide]);

  /** AI 修改已保存攻略（旧版本自动快照，可在历史版本中回退） */
  const doRevise = useCallback(async (): Promise<void> => {
    const instruction = reviseText.trim();
    if (!instruction || reviseBusy || !guide) return;
    setReviseBusy(true);
    try {
      await reviseMyGuide(guide.id, instruction);
      setReviseOpen(false);
      setReviseText('');
      load();
      onChanged();
      toast.success('修改完成，旧版本已存入历史');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI 修改失败');
    } finally {
      setReviseBusy(false);
    }
  }, [reviseText, reviseBusy, guide, load, onChanged]);

  const loadVersions = useCallback((): void => {
    if (!guide) return;
    setVersions(null);
    fetchGuideVersions(guide.id)
      .then((res) => setVersions(res.items))
      .catch(() => setVersions([]));
  }, [guide]);

  const openHistory = (): void => {
    setPreviewId(null);
    setHistoryOpen(true);
    loadVersions();
  };

  const doRestore = async (v: GuideVersionItem): Promise<void> => {
    if (!guide || restoringId != null) return;
    if (!window.confirm(`回退到「${v.note || '历史版本'}」？当前内容会自动备份。`)) return;
    setRestoringId(v.id);
    try {
      await restoreGuideVersion(guide.id, v.id);
      load();
      loadVersions();
      onChanged();
      toast.success('已回退，原内容已自动备份');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '回退失败');
    } finally {
      setRestoringId(null);
    }
  };

  const doSendComment = useCallback(async (): Promise<void> => {
    const text = commentText.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await postGuideComment(guideId, text, replyTo?.id);
      setCommentText('');
      setReplyTo(null);
      const res = await fetchGuideComments(guideId);
      setComments(res.items);
      setGuide((g) => (g ? { ...g, comment_count: res.total } : g));
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '评论失败');
    } finally {
      setSending(false);
    }
  }, [commentText, sending, guideId, replyTo, onChanged]);

  /** 登录成功后自动续做挂起动作（pending 登录跳转） */
  useEffect(() => {
    if (!user || !pendingActionRef.current) return;
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    if (action === 'like') void doLike();
    else if (action === 'checkup') void doCheckup();
    else inputRef.current?.focus();
    // pendingActionRef 先置空再执行，依赖变化引起的重复运行不会重复触发动作
  }, [user, doLike, doCheckup]);

  const guard = (action: 'like' | 'comment' | 'checkup'): boolean => {
    if (user) return true;
    pendingActionRef.current = action;
    onRequireLogin();
    return false;
  };

  const onShare = async (): Promise<void> => {
    const url = `${window.location.origin}/?guide=${guideId}`;
    const result = await shareLink({
      title: guide ? `${guide.title}｜游玩攻略` : '游玩攻略',
      // 与旅行分享格式对齐：第一字段=旅行地点（兜底「自定义攻略」），不展示来源标识
      text: guide
        ? `${guide.poi_name?.trim() || '自定义攻略'}${guide.days ? ` · ${guide.days} 天行程` : ''} · 评分 ${guide.score} · ${guide.like_count} 人点赞`
        : '一份实用游玩攻略',
      url,
    });
    const tip = shareResultToast(result);
    if (tip) toast[result === 'failed' ? 'error' : 'success'](tip);
  };

  /** 导出攻略长图（Canvas 渲染 Markdown → PNG 下载） */
  const [exportingImg, setExportingImg] = useState(false);
  const onExportImage = async (): Promise<void> => {
    if (!guide || exportingImg) return;
    setExportingImg(true);
    try {
      const msg = await downloadGuidePoster({
        id: guide.id,
        title: guide.title,
        content: guide.content,
        poiName: guide.poi_name,
        poiCity: guide.poi_city,
        days: guide.days,
        budget: guide.budget,
        score: guide.score,
        authorName: guide.author?.nickname,
        createdAt: guide.created_at,
      });
      toast.success(msg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '长图生成失败');
    } finally {
      setExportingImg(false);
    }
  };

  /** 分享到群聊：图文卡片（需登录，未登录走 pending 登录流程） */
  const [shareChatOpen, setShareChatOpen] = useState(false);
  const onShareToChat = (): void => {
    if (!guard('comment')) return;
    setShareChatOpen(true);
  };
  const guideCardContent = guide
    ? buildGuideCardMessage({
        guideId: guide.id,
        title: guide.title,
        poiName: guide.poi_name,
        source: guide.source,
        score: guide.score,
        likeCount: guide.like_count,
        days: guide.days,
        budget: guide.budget,
        image: guide.poi_image,
      })
    : '';

  const onDeleteComment = async (c: GuideComment): Promise<void> => {
    if (!window.confirm('删除这条评论吗？')) return;
    try {
      await deleteGuideComment(c.id);
      const res = await fetchGuideComments(guideId);
      setComments(res.items);
      setGuide((g) => (g ? { ...g, comment_count: res.total } : g));
      toast.success('已删除');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败');
    }
  };

  const isAuthor = Boolean(user && guide?.author && user.id === guide.author.id);
  // 组装两层评论树
  const roots = (comments ?? []).filter((c) => c.parent_id === null);
  const childrenOf = (id: number): GuideComment[] => (comments ?? []).filter((c) => c.parent_id === id);

  return (
    <div className="flex h-full flex-col bg-cream">
      {/* 头部 */}
      <header className="safe-top flex shrink-0 items-center gap-2 px-3 pb-2 pt-3">
        <button
          type="button"
          onClick={onBack}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-ink shadow-sm shadow-ink/[0.06] transition active:scale-95"
          aria-label="返回"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <p className="min-w-0 flex-1 truncate text-[15px] font-bold text-ink">攻略详情</p>
        {isAuthor && (
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="flex h-9 items-center gap-1 rounded-full bg-white px-3 text-xs font-bold text-ink shadow-sm shadow-ink/[0.06] transition active:scale-95"
          >
            <Pencil className="h-3.5 w-3.5" /> 编辑
          </button>
        )}
        <button
          type="button"
          onClick={() => void onExportImage()}
          disabled={exportingImg}
          aria-label="导出攻略长图"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-mint-deep shadow-sm shadow-ink/[0.06] transition active:scale-95 disabled:opacity-60"
        >
          {exportingImg ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => void onShare()}
          aria-label="分享攻略到微信"
          className="flex h-9 items-center gap-1 rounded-full bg-white px-3 text-xs font-bold text-mint-deep shadow-sm shadow-ink/[0.06] transition active:scale-95"
        >
          <Link2 className="h-3.5 w-3.5" /> 分享
        </button>
        <button
          type="button"
          onClick={onShareToChat}
          aria-label="发送攻略到群聊"
          className="flex h-9 items-center gap-1 rounded-full bg-mint/10 px-3 text-xs font-bold text-mint-deep transition active:scale-95"
        >
          <Send className="h-3.5 w-3.5" /> 发群聊
        </button>
      </header>

      {error ? (
        <ErrorState title="攻略加载失败" onRetry={load} />
      ) : !guide ? (
        <ListSkeleton rows={6} />
      ) : (
        <PullToRefresh onRefresh={load} className="min-h-0 flex-1">
          <article className="admin-fade px-4 pb-6 pt-1">
            <h1 className="text-[20px] font-extrabold leading-snug tracking-tight text-ink">{guide.title}</h1>

            {/* 元信息行 */}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-soft">
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-bold',
                  guide.source === 'ai' ? 'bg-mint/12 text-mint-deep' : 'bg-sky/15 text-sky-700',
                )}
              >
                {guide.source === 'ai' ? <Sparkles className="h-3 w-3" /> : null}
                {guide.source === 'ai' ? 'AI 生成' : '自定义'}
              </span>
              <span className="inline-flex items-center gap-0.5">
                <MapPin className="h-3 w-3" />
                {guide.poi_city ? `${guide.poi_city} · ` : ''}
                {guide.poi_name}
              </span>
              <span>{guide.days} 天</span>
              {guide.budget ? <span>预算 ¥{guide.budget}</span> : null}
              <span
                className={cn(
                  'ml-auto inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-bold',
                  guide.score > 0
                    ? 'bg-sun/15 text-amber-700'
                    : guide.score < 0
                      ? 'bg-coral/10 text-coral'
                      : 'bg-ink/[0.05] text-ink-soft',
                )}
              >
                <Star className="h-3 w-3" /> {guide.score}
              </span>
            </div>

            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-soft">
              {guide.author ? (
                <>
                  <UserAvatar url={guide.author.avatar_url} name={guide.author.nickname} size="sm" />
                  <span className="inline-flex items-center gap-0.5">
                    <User className="h-3 w-3" /> {guide.author.nickname}
                  </span>
                </>
              ) : (
                <span className="inline-flex items-center gap-0.5">
                  <User className="h-3 w-3" /> 匿名用户
                </span>
              )}
            </div>

            {/* 正文 */}
            <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm shadow-ink/[0.04]">
              <Markdown text={guide.content} />
            </div>

            {/* 互动栏：点赞 / 评论数 */}
            <div className="mt-3 flex items-center gap-2.5">
              <button
                type="button"
                disabled={likeBusy}
                onClick={() => {
                  if (guard('like')) void doLike();
                }}
                className={cn(
                  'flex h-10 flex-1 items-center justify-center gap-1.5 rounded-2xl text-sm font-bold shadow-sm transition active:scale-[0.98]',
                  liked ? 'bg-coral/10 text-coral' : 'bg-white text-ink',
                )}
              >
                <Heart className={cn('h-4.5 w-4.5', liked && 'fill-coral')} />
                {liked ? '已点赞' : '点赞'} {likeCount > 0 ? likeCount : ''}
              </button>
              <div className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white text-sm font-bold text-ink shadow-sm">
                <MessageCircle className="h-4.5 w-4.5 text-sky" />
                评论 {guide.comment_count > 0 ? guide.comment_count : ''}
              </div>
            </div>

            {/* 作者工具：AI 修改 / 历史版本 */}
            {isAuthor && (
              <div className="mt-3 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setReviseOpen(true)}
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white text-sm font-bold text-mint-deep shadow-sm transition active:scale-[0.98]"
                >
                  <Wand2 className="h-4 w-4" /> AI 修改
                </button>
                <button
                  type="button"
                  onClick={openHistory}
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white text-sm font-bold text-ink shadow-sm transition active:scale-[0.98]"
                >
                  <History className="h-4 w-4" /> 历史版本
                </button>
              </div>
            )}

            {/* 作者工具：行程应急重排（行中突发一键重排） */}
            {isAuthor && (
              <button
                type="button"
                onClick={() => setReplanOpen(true)}
                className="mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-coral/12 to-sun/15 text-sm font-bold text-coral shadow-sm transition active:scale-[0.98]"
              >
                <Siren className="h-4 w-4" /> 行程应急重排
                <span className="text-[11px] font-normal text-ink-soft">误车 / 闭园 / 天气突变</span>
              </button>
            )}

            {/* AI 攻略体检 */}
            <div className="mt-3">
              <button
                type="button"
                disabled={checkupBusy}
                onClick={() => {
                  if (guard('checkup')) void doCheckup();
                }}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-sky/15 to-mint/15 text-sm font-bold text-mint-deep shadow-sm transition active:scale-[0.98] disabled:opacity-60"
              >
                {checkupBusy ? (
                  <>
                    <Sparkles className="h-4 w-4 animate-pulse" /> AI 正在体检攻略…
                  </>
                ) : (
                  <>
                    <Stethoscope className="h-4 w-4" /> AI 攻略体检{checkup ? '（重新体检）' : ''}
                  </>
                )}
              </button>
              {checkup ? (
                <div className="mt-2 rounded-2xl bg-white p-4 shadow-sm shadow-ink/[0.04]">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        'flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-full text-lg font-black text-white',
                        checkup.score >= 85 ? 'bg-mint' : checkup.score >= 60 ? 'bg-sun' : 'bg-coral',
                      )}
                    >
                      {checkup.score}
                      <span className="text-[8px] font-bold opacity-90">健康分</span>
                    </span>
                    <p className="min-w-0 flex-1 text-[13px] font-semibold leading-relaxed text-ink">{checkup.summary}</p>
                  </div>
                  {checkup.issues.length > 0 ? (
                    <ul className="mt-3 space-y-1.5">
                      {checkup.issues.map((it, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-[12px] leading-relaxed text-ink">
                          <span
                            className={cn(
                              'mt-0.5 shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold text-white',
                              it.level === 'high' ? 'bg-coral' : it.level === 'medium' ? 'bg-sun' : 'bg-sky',
                            )}
                          >
                            {it.level === 'high' ? '严重' : it.level === 'medium' ? '注意' : '建议'}
                          </span>
                          {it.text}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-[12px] text-mint-deep">✅ 未发现明显问题，攻略质量不错</p>
                  )}
                  {checkup.suggestions.length > 0 ? (
                    <div className="mt-3 rounded-xl bg-mint/5 p-3">
                      <p className="mb-1 text-[11px] font-bold text-mint-deep">💡 改进建议</p>
                      <ul className="space-y-1">
                        {checkup.suggestions.map((s, i) => (
                          <li key={i} className="text-[12px] leading-relaxed text-ink-soft">· {s}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* 评论区 */}
            <section className="mt-3 rounded-2xl bg-white p-4 shadow-sm shadow-ink/[0.04]">
              <p className="mb-3 text-[13px] font-bold text-ink">评论 {guide.comment_count > 0 ? `(${guide.comment_count})` : ''}</p>
              {comments === null ? (
                <ListSkeleton rows={2} />
              ) : roots.length === 0 ? (
                <p className="py-4 text-center text-xs text-ink-soft">还没有评论，来说两句吧</p>
              ) : (
                <ul className="space-y-3.5">
                  {roots.map((c) => (
                    <li key={c.id}>
                      <CommentRow
                        c={c}
                        canDelete={Boolean(user && (user.id === c.user?.id || isAuthor))}
                        onReply={(target) => {
                          if (guard('comment')) {
                            setReplyTo(target);
                            inputRef.current?.focus();
                          }
                        }}
                        onDelete={(target) => void onDeleteComment(target)}
                      />
                      {childrenOf(c.id).length > 0 && (
                        <ul className="ml-9 mt-2.5 space-y-2.5 border-l-2 border-mint/20 pl-3">
                          {childrenOf(c.id).map((child) => (
                            <li key={child.id}>
                              <CommentRow
                                c={child}
                                canDelete={Boolean(user && (user.id === child.user?.id || isAuthor))}
                                onReply={(target) => {
                                  if (guard('comment')) {
                                    setReplyTo({ ...target, parent_id: c.id });
                                    inputRef.current?.focus();
                                  }
                                }}
                                onDelete={(target) => void onDeleteComment(target)}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <div className="h-20" />
          </article>
        </PullToRefresh>
      )}

      {/* 底部评论输入条 */}
      {guide && (
        <div className="shrink-0 border-t border-ink/[0.06] bg-white px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-2">
          {replyTo && (
            <div className="mb-1.5 flex items-center justify-between rounded-lg bg-mint/10 px-2.5 py-1 text-[11px] text-mint-deep">
              <span className="truncate">回复 {replyTo.user?.nickname ?? '旅行者'}</span>
              <button type="button" onClick={() => setReplyTo(null)} className="ml-2 shrink-0 font-bold">取消</button>
            </div>
          )}
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (guard('comment')) void doSendComment();
            }}
          >
            <input
              ref={inputRef}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              maxLength={500}
              placeholder={user ? '说点什么…' : '登录后参与评论'}
              onFocus={() => {
                if (!user) guard('comment');
              }}
              className="h-10 min-w-0 flex-1 rounded-full bg-ink/[0.05] px-4 text-[13px] text-ink outline-none placeholder:text-ink/35 focus:bg-mint/10"
            />
            <button
              type="submit"
              disabled={sending || !commentText.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mint text-ink shadow-mint transition active:scale-95 disabled:opacity-40"
              aria-label="发送评论"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      <EditGuideSheet
        open={editOpen}
        guide={guide}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          load();
          onChanged();
        }}
      />
      <GuideReplanSheet
        open={replanOpen}
        guide={guide}
        onClose={() => setReplanOpen(false)}
        onSaved={() => {
          load();
          onChanged();
        }}
      />
      {guide ? (
        <ShareToChatSheet
          open={shareChatOpen}
          cardContent={guideCardContent}
          cardTitle={guide.title}
          onClose={() => setShareChatOpen(false)}
        />
      ) : null}

      {/* AI 修改（仅作者；旧版本自动快照） */}
      <BottomSheet open={reviseOpen} onClose={() => setReviseOpen(false)} title="AI 修改攻略" size="auto">
        <p className="text-[12px] leading-relaxed text-ink-soft">
          用一句话描述修改要求，AI 只调整相关部分。修改前的内容会自动存入历史版本，可随时回退。
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {['第二天行程改轻松一些', '增加当地美食推荐', '压缩预算，多用公共交通'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setReviseText(s)}
              className="rounded-full bg-mint/10 px-2.5 py-1 text-[11px] font-semibold text-mint-deep transition active:scale-95"
            >
              {s}
            </button>
          ))}
        </div>
        <textarea
          value={reviseText}
          onChange={(e) => setReviseText(e.target.value)}
          maxLength={300}
          rows={3}
          placeholder="例如：把住宿换成民宿，预算控制在人均 500 元"
          className="mt-3 w-full resize-none rounded-xl bg-ink/[0.05] p-3 text-[13px] text-ink outline-none placeholder:text-ink/35 focus:bg-mint/10"
        />
        <button
          type="button"
          disabled={reviseBusy || !reviseText.trim()}
          onClick={() => void doRevise()}
          className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-mint text-sm font-bold text-ink shadow-mint transition active:scale-[0.98] disabled:opacity-50"
        >
          {reviseBusy ? (
            <>
              <Sparkles className="h-4 w-4 animate-pulse" /> AI 正在修改…
            </>
          ) : (
            <>
              <Wand2 className="h-4 w-4" /> 开始修改
            </>
          )}
        </button>
      </BottomSheet>

      {/* 历史版本（仅作者；预览 + 一键回退） */}
      <BottomSheet open={historyOpen} onClose={() => setHistoryOpen(false)} title="历史版本" size="tall">
        {versions === null ? (
          <ListSkeleton rows={3} />
        ) : versions.length === 0 ? (
          <p className="py-8 text-center text-xs leading-relaxed text-ink-soft">
            还没有历史版本。
            <br />
            AI 修改或手动编辑后会自动保存旧版本。
          </p>
        ) : (
          <ul className="space-y-2.5">
            {versions.map((v) => (
              <li key={v.id} className="rounded-2xl bg-white p-3 shadow-sm shadow-ink/[0.04]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-ink">{v.note || '历史版本'}</p>
                    <p className="mt-0.5 truncate text-[11px] text-ink-soft">
                      {new Date(v.created_at).toLocaleString('zh-CN', {
                        month: 'numeric',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {' · '}
                      {v.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={restoringId != null}
                    onClick={() => void doRestore(v)}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-mint/10 px-2.5 py-1 text-[11px] font-bold text-mint-deep transition active:scale-95 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" /> {restoringId === v.id ? '回退中…' : '恢复'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewId(previewId === v.id ? null : v.id)}
                  className="mt-1.5 text-[11px] font-semibold text-sky"
                >
                  {previewId === v.id ? '收起预览' : '预览内容'}
                </button>
                {previewId === v.id && (
                  <div className="mt-2 max-h-64 overflow-y-auto rounded-xl bg-cream p-3">
                    <Markdown text={v.content} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </BottomSheet>
    </div>
  );
}

function CommentRow({ c, canDelete, onReply, onDelete }: {
  c: GuideComment;
  canDelete: boolean;
  onReply: (c: GuideComment) => void;
  onDelete: (c: GuideComment) => void;
}) {
  return (
    <div className="flex gap-2.5">
      <UserAvatar url={c.user?.avatar_url ?? null} name={c.user?.nickname ?? '旅行者'} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-[12px] font-bold text-ink">{c.user?.nickname ?? '旅行者'}</p>
          <span className="shrink-0 text-[10px] text-ink-soft">{formatDateCN(c.created_at.slice(0, 10))}</span>
        </div>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink">{c.content}</p>
        <div className="mt-1 flex items-center gap-3">
          <button type="button" onClick={() => onReply(c)} className="text-[11px] font-semibold text-ink-soft">
            回复
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(c)}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-coral"
            >
              <Trash2 className="h-3 w-3" /> 删除
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
