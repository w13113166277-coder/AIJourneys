'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleHelp, Crosshair, LogOut, MapPin, Sparkles, Users } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useGeolocation } from '@/hooks/use-geolocation';
import { useUser } from '@/hooks/use-user';
import { useHistoryLayer } from '@/hooks/use-history-layer';
import { refreshUnread, useUnreadTrips } from '@/hooks/unread-store';
import { PoiList } from '@/components/poi/poi-list';
import { PoiDetailSheet } from '@/components/poi/poi-detail-sheet';
import CustomPlaceSheet from '@/components/poi/custom-place-sheet';
import { DecideSheet } from '@/components/poi/decide-sheet';
import { GuideSheet } from '@/components/guide/guide-sheet';
import { CreateTripSheet } from '@/components/trip/create-trip-sheet';
import { JoinTripSheet } from '@/components/trip/join-trip-sheet';
import { LoginSheet } from '@/components/auth/login-sheet';
import { BindPhoneSheet } from '@/components/auth/bind-phone-sheet';
import { RealnameSheet } from '@/components/auth/realname-sheet';
import { PlaceSearchBar } from '@/components/search/place-search-bar';
import { UserAvatar } from '@/components/user/user-avatar';
import { BottomNav, type TabKey } from '@/components/layout/bottom-nav';
import { GuidesPanel } from '@/components/tab/guides-panel';
import { TripsPanel } from '@/components/tab/trips-panel';
import { MessagesPanel } from '@/components/tab/messages-panel';
import { MePanel } from '@/components/tab/me-panel';
import { ChatView } from '@/components/chat/chat-view';
import { GuideDetailView } from '@/components/guide/guide-detail-view';
import { HelpSheet } from '@/components/help/help-sheet';
import { PermissionSheet } from '@/components/me/permission-sheet';
import { DeleteAccountSheet } from '@/components/me/delete-account-sheet';
import { WelcomeSheet } from '@/components/welcome/welcome-sheet';
import { TripCreatedDialog } from '@/components/trip/trip-created-dialog';
import { OverlayPage } from '@/components/common/overlay-page';
import { toggleFavorite, deleteAccount, ApiError } from '@/lib/api';
import { POI_TABS, DEFAULT_TAB } from '@/lib/poi-categories';
import { DEFAULT_CENTER, type LatLng } from '@/lib/geo';
import type { PoiCandidate, PoiCard, PoiDetail, TripSummary } from '@/lib/types';
import { cn } from '@/lib/utils';

/** 默认城市兜底：无法定位也未搜索时展示 */
const DEFAULT_CITY = '北京';

export function HomeApp() {
  // ---------- 底部 Tab ----------
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  /** 约伴广场快捷入口信号：首页「找同游」跳转后触发行程 Tab 切到广场 */
  const [tripsPlazaSignal, setTripsPlazaSignal] = useState(0);
  /** 懒挂载：访问过的 Tab 才渲染，之后保留状态 */
  const [visitedTabs, setVisitedTabs] = useState<Set<TabKey>>(new Set(['home']));
  /** 详情抽屉打开状态镜像（供 switchTab 闭包读取，避免 useCallback 依赖过期） */
  const detailOpenIdRef = useRef<number | null>(null);
  // Tab 作为历史层：系统返回 / 右滑回到首页
  useHistoryLayer(activeTab !== 'home', () => setActiveTab('home'));
  const switchTab = useCallback((t: TabKey) => {
    setVisitedTabs((prev) => (prev.has(t) ? prev : new Set(prev).add(t)));
    // 切 Tab 关闭「发起旅行成功」弹窗（z-3000），避免其遮挡新 Tab 内容
    setTripCreated(null);
    // 详情抽屉打开时切 Tab：抽屉历史层关闭是异步 history.back()，
    // 须等其 popstate 完成再切 Tab（Tab 同为历史层），否则新 Tab 层会被该 popstate 误关
    if (detailOpenIdRef.current !== null) {
      setDetailOpenId(null);
      window.setTimeout(() => setActiveTab(t), 80);
    } else {
      setActiveTab(t);
    }
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }, []);

  // ---------- 全屏浮层（Tab 之上）----------
  const [fullChat, setFullChat] = useState<{ tripId: number; title: string } | null>(null);
  const [guideDetailId, setGuideDetailId] = useState<number | null>(null);
  // 退场期间保留最近一次非空内容（同步读取避免一帧空闪），供 OverlayPage enter/exit 动画完整渲染
  const fullChatRef = useRef(fullChat);
  if (fullChat !== null) fullChatRef.current = fullChat;
  const retainedFullChat = fullChat ?? fullChatRef.current;
  const guideIdRef = useRef(guideDetailId);
  if (guideDetailId !== null) guideIdRef.current = guideDetailId;
  const retainedGuideId = guideDetailId ?? guideIdRef.current;
  /** 攻略详情打开后是否直达编辑面板（发起旅行自动生成攻略的「编辑攻略」入口） */
  const [guideAutoEdit, setGuideAutoEdit] = useState(false);
  /** 使用指南弹层（未登录也可查看） */
  const [helpOpen, setHelpOpen] = useState(false);
  /** 权限说明弹层 */
  const [permissionOpen, setPermissionOpen] = useState(false);
  /** 注销账号二次确认弹层 */
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  /** 首次进入价值引导（未登录 + 首次访问时自动弹出，演示模式入口前置） */
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  /** 攻略详情关闭后通知攻略 Tab 刷新（新评价等） */
  const [guidesRefreshKey, setGuidesRefreshKey] = useState(0);
  useHistoryLayer(fullChat !== null, () => setFullChat(null));
  useHistoryLayer(guideDetailId !== null, () => setGuideDetailId(null));

  // ---------- 定位 ----------
  const geo = useGeolocation();
  /** 浏览中心：定位点 或 搜索点（含城市名） */
  const [center, setCenter] = useState<(LatLng & { city?: string | null; label?: string | null; from: 'gps' | 'search' | 'default' }) | null>(null);
  /** 分类 tab */
  const [tab, setTab] = useState<string>(DEFAULT_TAB);
  const [pois, setPois] = useState<PoiCard[]>([]);
  const [activeCity, setActiveCity] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedPoiId, setSelectedPoiId] = useState<number | null>(null);

  // ---------- 用户 ----------
  const { user, loading: userLoading, refresh: refreshUser, logout: hookLogout } = useUser();
  const [loginOpen, setLoginOpen] = useState(false);
  const [bindPhoneOpen, setBindPhoneOpen] = useState(false);
  const [changePhoneOpen, setChangePhoneOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  // 微信/支付宝登录回调带 bind_phone=1 时，弹出绑定手机号引导（仅一次，清理 URL 参数）
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('bind_phone') === '1') {
      setBindPhoneOpen(true);
      params.delete('bind_phone');
      const q = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${q ? `?${q}` : ''}`);
    }
  }, []);

  // 登录后启动未读轮询（全局角标：行程 / 消息 Tab）
  const unread = useUnreadTrips(Boolean(user));
  useEffect(() => {
    if (user) void refreshUnread();
  }, [user]);

  // ---------- 首次进入价值引导 ----------
  // 仅「未登录 + 本机首次访问 + 非分享落地」时自动弹出一次；已看过/已登录不再打扰
  const welcomeShownRef = useRef(false);
  useEffect(() => {
    if (welcomeShownRef.current || userLoading) return;
    if (user) return;
    welcomeShownRef.current = true;
    try {
      if (localStorage.getItem('ai_travel_welcome_seen_v1')) return;
      if (sessionStorage.getItem('share_target')) return; // 分享链接落地不干扰
    } catch { /* 隐私模式忽略 */ }
    setWelcomeOpen(true);
  }, [userLoading, user]);

  const closeWelcome = useCallback((): void => {
    setWelcomeOpen(false);
    try { localStorage.setItem('ai_travel_welcome_seen_v1', '1'); } catch { /* 忽略 */ }
  }, []);
  const handleWelcomeOpenLogin = useCallback((): void => {
    closeWelcome();
    setLoginOpen(true);
  }, [closeWelcome]);

  // 支付宝授权回跳参数消费（?login=alipay 成功 / ?alipay_error=xxx 失败），toast 后清理 URL
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const login = params.get('login');
    const alipayError = params.get('alipay_error');
    if (!login && !alipayError) return;
    if (login === 'alipay') {
      toast.success('支付宝登录成功，欢迎回来！');
      void refreshUser();
    } else if (alipayError) {
      const messages: Record<string, string> = {
        terms_required: '请先阅读并勾选《用户协议》和《免责声明》后再登录',
        denied: '你已取消支付宝授权',
        invalid_state: '登录状态校验失败，请重试',
        not_configured: '支付宝登录暂未开放，请使用用户名密码登录',
        auth_failed: '支付宝授权失败，请重试',
        userinfo_failed: '支付宝用户信息获取失败，请重试',
        server_error: '登录服务异常，请稍后重试',
      };
      toast.error(messages[alipayError] ?? '支付宝登录失败，请重试');
      if (alipayError === 'terms_required') setLoginOpen(true);
    }
    window.history.replaceState(null, '', window.location.pathname);
  }, [refreshUser]);
  /** 实名认证引导弹层（reason 为空字符串时从个人中心打开） */
  const [realnameState, setRealnameState] = useState<{ open: boolean; reason: string }>({ open: false, reason: '' });

  // ---------- 交互弹层 ----------
  const [detailOpenId, setDetailOpenId] = useState<number | null>(null);
  useEffect(() => {
    detailOpenIdRef.current = detailOpenId;
  }, [detailOpenId]);
  const [guidePoi, setGuidePoi] = useState<PoiDetail | null>(null);
  const [tripPoi, setTripPoi] = useState<PoiDetail | null>(null);
  const [joinTrip, setJoinTrip] = useState<{ trip: TripSummary; poiName: string } | null>(null);
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);
  /** 详情打开后需要高亮/滚动的旅行 id（分享链接落地 & 发起成功） */
  const [detailHighlightTripId, setDetailHighlightTripId] = useState<number | null>(null);
  /** 发起旅行成功弹窗 */
  const [tripCreated, setTripCreated] = useState<{ trip: TripSummary; poi: PoiDetail } | null>(null);
  /** 自定义旅行地面板 */
  const [customPlaceOpen, setCustomPlaceOpen] = useState(false);
  /** 去哪玩决策助手面板 */
  const [decideOpen, setDecideOpen] = useState(false);
  /** 自定义地点创建后请求详情直接打开「发起旅行」表单（信号量：变化即触发） */
  const [detailCreateSignal, setDetailCreateSignal] = useState(0);

  // 分享链接落地：?poi=<id>&trip=<id> 打开详情并定位旅行；?guide=<id> 打开攻略详情；消费后清理 URL
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const poiParam = params.get('poi');
    const tripParam = params.get('trip');
    const guideParam = params.get('guide');
    const url = new URL(window.location.href);
    if (guideParam) {
      const guideId = Number(guideParam);
      if (Number.isFinite(guideId) && guideId > 0) {
        setGuideDetailId(guideId);
        // 记录分享目标：未登录用户完成登录后恢复（pending 跳转）
        try {
          sessionStorage.setItem('share_target', `guide:${guideId}`);
        } catch { /* 隐私模式忽略 */ }
      }
      url.searchParams.delete('guide');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      return;
    }
    if (!poiParam) return;
    const poiId = Number(poiParam);
    if (!Number.isFinite(poiId) || poiId <= 0) return;
    setActiveTab('home');
    setDetailOpenId(poiId);
    if (tripParam) {
      const tripId = Number(tripParam);
      if (Number.isFinite(tripId) && tripId > 0) setDetailHighlightTripId(tripId);
    }
    try {
      sessionStorage.setItem('share_target', tripParam ? `poi:${poiId}:${tripParam}` : `poi:${poiId}`);
    } catch { /* 隐私模式忽略 */ }
    url.searchParams.delete('poi');
    url.searchParams.delete('trip');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, []);

  /** 待登录后续动作：登录成功后执行 */
  const pendingAction = useRef<(() => void) | null>(null);

  // ---------- 定位流程 ----------
  useEffect(() => {
    geo.locate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (geo.status === 'success') {
      setCenter((c) =>
        c?.from === 'search' ? c : { lat: geo.coords.lat, lng: geo.coords.lng, city: null, label: '我的位置', from: 'gps' },
      );
    } else if (geo.status === 'denied' || geo.status === 'unavailable') {
      setCenter((c) => c ?? { lat: DEFAULT_CENTER.lat, lng: DEFAULT_CENTER.lng, city: DEFAULT_CITY, label: DEFAULT_CITY, from: 'default' });
      if (geo.errorMessage) toast('定位失败', { description: `${geo.errorMessage}，也可以手动搜索城市` });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo.status]);

  // ---------- 加载 POI 列表（含拉新闭环） ----------
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setListLoading(true);
    setListError(null);
    try {
      const params = new URLSearchParams();
      if (center) {
        params.set('lat', String(center.lat));
        params.set('lng', String(center.lng));
        if (center.city) params.set('city', center.city);
      }
      params.set('tab', tab);
      const res = await fetch(`/api/pois?${params.toString()}`);
      const json = (await res.json()) as { pois?: PoiCard[]; city?: string | null; error?: string };
      if (seq !== loadSeq.current) return;
      if (!res.ok) throw new Error(json.error ?? '加载失败');
      setPois(json.pois ?? []);
      setActiveCity(json.city ?? center?.city ?? null);
    } catch (err) {
      if (seq !== loadSeq.current) return;
      setPois([]);
      setListError(err instanceof Error ? err.message : '加载失败，请稍后重试');
    } finally {
      if (seq === loadSeq.current) setListLoading(false);
    }
  }, [center, tab]);

  useEffect(() => {
    if (center) void load();
  }, [center, tab, load]);

  // ---------- 搜索定位 ----------
  const handlePickSearch = useCallback((c: PoiCandidate) => {
    const city = c.city?.trim() || null;
    setCenter({ lat: c.lat, lng: c.lng, city, label: c.name, from: 'search' });
    setTab(DEFAULT_TAB);
  }, []);

  const backToGps = useCallback((): void => {
    if (geo.status === 'success') {
      setCenter({ lat: geo.coords.lat, lng: geo.coords.lng, city: null, label: '我的位置', from: 'gps' });
      setTab(DEFAULT_TAB);
    } else {
      geo.locate();
    }
  }, [geo]);

  // ---------- 详情 ----------
  const openDetail = useCallback((poiId: number) => {
    setSelectedPoiId(poiId);
    setDetailOpenId(poiId);
  }, []);

  /** 从 Tab/小背包打开 POI：切回首页并打开详情（首页保持挂载，列表状态不丢） */
  const openPoiFromPanel = useCallback((poiId: number) => {
    setActiveTab('home');
    setTimeout(() => openDetail(poiId), 0);
  }, [openDetail]);

  /** 从约伴广场打开旅行：切回首页，打开详情并高亮该旅行 */
  const openTripFromPanel = useCallback((poiId: number, tripId: number) => {
    setActiveTab('home');
    setTimeout(() => {
      setDetailOpenId(poiId);
      setDetailHighlightTripId(tripId);
    }, 0);
  }, []);

  /** 首页「找同游」：切到行程 Tab 并直接打开约伴广场 */
  const openPlaza = useCallback(() => {
    switchTab('trips');
    setTripsPlazaSignal((s) => s + 1);
  }, [switchTab]);

  // ---------- 登录门禁 ----------
  const requireLogin = useCallback((next?: () => void): boolean => {
    if (user) return true;
    pendingAction.current = next ?? null;
    setLoginOpen(true);
    return false;
  }, [user]);

  const handleLoginSuccess = useCallback((): void => {
    setLoginOpen(false);
    void refreshUser().then(() => {
      const action = pendingAction.current;
      pendingAction.current = null;
      action?.();
      // 分享链接 pending 跳转恢复：登录成功后若无其他动作，恢复打开分享目标
      if (!action) {
        try {
          const target = sessionStorage.getItem('share_target');
          if (target) {
            sessionStorage.removeItem('share_target');
            const [kind, a, b] = target.split(':');
            if (kind === 'guide') {
              const gid = Number(a);
              if (Number.isFinite(gid) && gid > 0) setGuideDetailId(gid);
            } else if (kind === 'poi') {
              const pid = Number(a);
              if (Number.isFinite(pid) && pid > 0) {
                setActiveTab('home');
                setDetailOpenId(pid);
                const tid = Number(b);
                if (Number.isFinite(tid) && tid > 0) setDetailHighlightTripId(tid);
              }
            }
          }
        } catch { /* 忽略 */ }
      }
    });
  }, [refreshUser]);

  // ---------- 收藏 ----------
  const handleToggleFavorite = useCallback(async (poi: PoiCard | PoiDetail): Promise<void> => {
    const doToggle = async (): Promise<void> => {
      try {
        const res = await toggleFavorite(poi.id, !poi.favorited);
        toast.success(res.favorited ? '已加入收藏 💗' : '已取消收藏');
        setPois((prev) => prev.map((p) => (p.id === poi.id ? { ...p, favorited: res.favorited } : p)));
        setDetailRefreshKey((k) => k + 1);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          requireLogin(() => void doToggle());
        } else {
          toast.error(err instanceof Error ? err.message : '操作失败');
        }
      }
    };
    if (!requireLogin(() => void doToggle())) return;
    await doToggle();
  }, [requireLogin]);

  // ---------- 攻略 / 旅行 ----------
  const handleOpenGuideGenerator = useCallback((poi: PoiDetail) => {
    setGuidePoi(poi);
  }, []);

  const handleGuideSaved = useCallback((): void => {
    setDetailRefreshKey((k) => k + 1);
    setGuidesRefreshKey((k) => k + 1);
  }, []);

  const handleCreateTrip = useCallback((poi: PoiDetail) => {
    if (!requireLogin(() => setTripPoi(poi))) return;
    setTripPoi(poi);
  }, [requireLogin]);

  const handleTripCreated = useCallback(
    (trip: TripSummary, created: boolean): void => {
      setDetailRefreshKey((k) => k + 1);
      setDetailHighlightTripId(trip.id);
      void load();
      // 仅真正新建时弹成功/分享弹窗（幂等命中同日旅行不弹）
      if (created && tripPoi) setTripCreated({ trip, poi: tripPoi });
    },
    [load, tripPoi],
  );

  const handleJoinTrip = useCallback((trip: TripSummary, poiName: string): void => {
    if (!requireLogin(() => setJoinTrip({ trip, poiName }))) return;
    setJoinTrip({ trip, poiName });
  }, [requireLogin]);

  const handleJoined = useCallback((): void => {
    setDetailRefreshKey((k) => k + 1);
    void load();
  }, [load]);

  const handleLogout = useCallback(async (): Promise<void> => {
    await hookLogout();
    setUserMenuOpen(false);
    toast.success('已退出登录');
  }, [hookLogout]);

  const handleDeleteAccount = useCallback(async (): Promise<void> => {
    // 二次确认已由 DeleteAccountSheet 承担，这里直接执行删除 + 退出
    await deleteAccount();
    await hookLogout();
    setUserMenuOpen(false);
    toast.success('账号已注销');
  }, [hookLogout]);

  const origin: LatLng | null = useMemo(
    () => (center ? { lat: center.lat, lng: center.lng } : null),
    [center],
  );

  const locating = geo.status === 'locating';
  const isHome = activeTab === 'home';

  return (
    <main className="relative mx-auto flex h-dvh w-full max-w-[480px] flex-col overflow-hidden bg-cream">
      <Toaster position="top-center" richColors duration={3000} closeButton />

      {/* ===== 首页（列表式信息流，无地图），切走后保持挂载以记忆搜索/列表状态 ===== */}
      <div className={cn('flex min-h-0 flex-1 flex-col', isHome ? '' : 'hidden')}>
        {/* ===== 顶栏：品牌 + 搜索 + 用户（pt 避让系统状态栏安全区，真机不堆叠） ===== */}
        <div className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+1rem)]">
          <button
            type="button"
            onClick={() => switchTab('home')}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-2 shadow-[0_2px_10px_rgba(15,46,34,0.06)] ring-1 ring-ink/5 transition active:scale-95"
          >
            <Sparkles className="h-4 w-4 text-mint-deep" />
            <span className="text-sm font-bold text-ink">AI旅行</span>
          </button>
          <PlaceSearchBar onPick={handlePickSearch} />
          {userLoading ? (
            <span className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-white/80" />
          ) : user ? (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                className="rounded-full ring-2 ring-white/90 transition active:scale-95"
              >
                <UserAvatar name={user.nickname} url={user.avatar_url} />
              </button>
              {userMenuOpen && (
                <>
                  <button type="button" aria-label="关闭菜单" className="fixed inset-0 z-20 cursor-default" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 top-11 z-30 w-44 overflow-hidden rounded-2xl bg-white shadow-[0_8px_30px_rgba(15,46,34,0.18)]">
                    <p className="truncate px-4 pb-1 pt-3 text-sm font-bold text-ink">{user.nickname}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        switchTab('me');
                      }}
                      className="block w-full px-4 py-2.5 text-left text-sm text-ink transition hover:bg-cream"
                    >
                      👤 个人中心
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setHelpOpen(true);
                      }}
                      className="block w-full px-4 py-2.5 text-left text-sm text-ink transition hover:bg-cream"
                    >
                      ❓ 使用指南
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="flex w-full items-center gap-1.5 px-4 pb-3 pt-1.5 text-left text-xs text-ink-soft transition hover:bg-cream"
                    >
                      <LogOut className="h-3.5 w-3.5" /> 退出登录
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <button
                type="button"
                aria-label="使用指南"
                onClick={() => setHelpOpen(true)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-mint-deep shadow-[0_2px_10px_rgba(15,46,34,0.06)] ring-1 ring-ink/5 transition active:scale-95"
              >
                <CircleHelp className="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="h-9 shrink-0 rounded-full bg-mint px-3.5 text-xs font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.35)] transition active:scale-95"
              >
                登录
              </button>
            </>
          )}
        </div>

        {/* ===== 位置标题行：当前城市 + 重新定位 + 找同游 ===== */}
        <div className="flex shrink-0 items-center gap-1.5 px-4 pb-1 pt-1">
          <MapPin className="h-4 w-4 shrink-0 text-coral" />
          <span className="truncate text-base font-bold text-ink">
            {activeCity ? `${activeCity}附近` : '附近'}
          </span>
          {center?.label && center.from === 'search' && (
            <span className="truncate text-xs text-ink-soft">· {center.label}</span>
          )}
          {center?.from !== 'gps' && (
            <button
              type="button"
              onClick={backToGps}
              className="tap-highlight-none flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-ink-soft ring-1 ring-ink/10 transition active:scale-95"
            >
              <Crosshair className="h-3.5 w-3.5" /> 重新定位
            </button>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={openPlaza}
              className="tap-highlight-none flex items-center gap-1 rounded-full bg-mint/10 px-2.5 py-1 text-[11px] font-bold text-mint-deep transition active:scale-95"
            >
              <Users className="h-3.5 w-3.5" /> 找同游
            </button>
            <span className="text-[11px] text-ink-soft">{pois.length} 个推荐</span>
          </div>
        </div>

          {/* 分类 Tabs */}
          <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto px-4 py-2">
            {POI_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  'h-10 shrink-0 rounded-full px-3.5 text-xs font-bold transition active:scale-95',
                  tab === t.key
                    ? 'bg-mint text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)]'
                    : 'bg-white text-ink-soft',
                )}
              >
                {t.emoji} {t.key}
              </button>
            ))}
          </div>

          {/* 列表（移动端底部避让导航栏，桌面恢复常规留白） */}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(80px+env(safe-area-inset-bottom))] md:pb-4">
            <PoiList
              pois={pois}
              loading={listLoading}
              error={listError}
              activeId={selectedPoiId}
              onSelect={openDetail}
              onToggleFavorite={(poi) => void handleToggleFavorite(poi)}
              onRetry={() => void load()}
              onCustomPlace={() => setCustomPlaceOpen(true)}
              onDecide={() => setDecideOpen(true)}
            />
          </div>
      </div>

      {/* ===== Tab 页面（懒挂载，挂载后保留） ===== */}
      {visitedTabs.has('guides') && (
        <div className={cn('min-h-0 flex-1', isHome ? 'hidden' : activeTab === 'guides' ? '' : 'hidden')}>
          <GuidesPanel
            user={user}
            city={activeCity}
            onOpenGuide={(g) => setGuideDetailId(g.id)}
            onRequireLogin={() => setLoginOpen(true)}
          />
        </div>
      )}
      {visitedTabs.has('trips') && (
        <div className={cn('min-h-0 flex-1', isHome ? 'hidden' : activeTab === 'trips' ? '' : 'hidden')}>
          <TripsPanel
            refreshKey={guidesRefreshKey}
            user={user}
            city={activeCity}
            onOpenPoi={openPoiFromPanel}
            onOpenTrip={openTripFromPanel}
            plazaSignal={tripsPlazaSignal}
            onOpenChat={(t) => setFullChat({ tripId: t.trip_id, title: t.poi_name })}
            onGoHome={() => switchTab('home')}
            onRequireLogin={() => setLoginOpen(true)}
          />
        </div>
      )}
      {visitedTabs.has('messages') && (
        <div className={cn('min-h-0 flex-1', isHome ? 'hidden' : activeTab === 'messages' ? '' : 'hidden')}>
          <MessagesPanel
            refreshKey={guidesRefreshKey}
            user={user}
            onOpenChat={(t) => setFullChat({ tripId: t.trip_id, title: t.poi_name })}
            onRequireLogin={() => setLoginOpen(true)}
            onOpenPoi={(poiId, tripId) => {
              setActiveTab('home');
              setTimeout(() => {
                setDetailOpenId(poiId);
                if (tripId) setDetailHighlightTripId(tripId);
              }, 0);
            }}
            onOpenGuide={(guideId) => setGuideDetailId(guideId)}
          />
        </div>
      )}
      {visitedTabs.has('me') && (
        <div className={cn('min-h-0 flex-1', isHome ? 'hidden' : activeTab === 'me' ? '' : 'hidden')}>
          <MePanel
            user={user}
            origin={origin}
            onRequireLogin={() => setLoginOpen(true)}
            onRequireRealname={() => setRealnameState({ open: true, reason: '' })}
            onLogout={() => void handleLogout()}
            onDeleteAccount={() => setDeleteAccountOpen(true)}
            onOpenPoi={openPoiFromPanel}
            onOpenGuide={(g) => setGuideDetailId(g.id)}
            onUserChanged={() => void refreshUser()}
            onOpenHelp={() => setHelpOpen(true)}
            onOpenPermissions={() => setPermissionOpen(true)}
            onChangePhone={() => setChangePhoneOpen(true)}
          />
        </div>
      )}

      {/* ===== 底部导航（移动端/窄屏；常驻挂载于最顶层 z-[2100]，不被内容/弹层遮挡；全屏浮层打开时下滑隐藏避让，平滑过渡不闪烁） ===== */}
      <BottomNav
        active={activeTab}
        onChange={switchTab}
        unreadTotal={unread.total}
        unreadTripCount={unread.trips.length}
        hidden={fullChat !== null || guideDetailId !== null}
      />

      {/* ===== 定位遮罩 ===== */}
      {locating && isHome && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-cream/80 backdrop-blur-sm">
          <span className="relative flex h-14 w-14 items-center justify-center">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint/40" />
            <span className="text-3xl">📍</span>
          </span>
          <p className="text-sm font-semibold text-ink">正在寻找你的位置…</p>
        </div>
      )}

      {/* ===== 全屏浮层 ===== */}
      {/* z-2050：高于详情抽屉 BottomSheet(z-2000)，群聊/攻略从详情打开时直接盖上，抽屉无需关闭 */}
      <OverlayPage open={fullChat !== null} className="absolute inset-0 z-[2050]">
        {retainedFullChat && (
          <ChatView
            tripId={retainedFullChat.tripId}
            currentUserId={user?.id ?? null}
            title={retainedFullChat.title}
            onBack={() => setFullChat(null)}
            onLeftTrip={() => {
              setFullChat(null);
              setGuidesRefreshKey((k) => k + 1);
            }}
            onOpenCard={(card) => {
              if (card.kind === 'trip' && card.poi_id != null) {
                setFullChat(null);
                // 群聊历史层关闭是异步 history.back()，延迟打开详情，
                // 避免详情层 push 后被该 popstate 误关（详见 use-history-layer）
                const poiId2 = card.poi_id;
                const tripId2 = card.trip_id;
                window.setTimeout(() => {
                  setDetailOpenId(poiId2);
                  if (tripId2 != null) setDetailHighlightTripId(tripId2);
                }, 80);
              } else if (card.kind === 'guide' && card.guide_id != null) {
                setGuideDetailId(card.guide_id);
              }
            }}
          />
        )}
      </OverlayPage>
      <OverlayPage open={guideDetailId !== null} className="absolute inset-0 z-[2050]">
        {retainedGuideId !== null && (
          <GuideDetailView
            guideId={retainedGuideId}
            user={user}
            autoEdit={guideAutoEdit}
            onBack={() => {
              setGuideDetailId(null);
              setGuideAutoEdit(false);
            }}
            onChanged={() => setGuidesRefreshKey((k) => k + 1)}
            onRequireLogin={() => setLoginOpen(true)}
          />
        )}
      </OverlayPage>

      {/* ===== 使用指南（未登录可查看，BottomSheet 内置历史层栈） ===== */}
      <HelpSheet open={helpOpen} onClose={() => setHelpOpen(false)} />

      {/* ===== 权限说明（检测/重新授权位置、通知、手机状态权限） ===== */}
      <PermissionSheet open={permissionOpen} onClose={() => setPermissionOpen(false)} />

      {/* ===== 注销账号二次确认（明确删除范围 + 不可恢复警告） ===== */}
      <DeleteAccountSheet
        open={deleteAccountOpen}
        onClose={() => setDeleteAccountOpen(false)}
        onConfirm={handleDeleteAccount}
      />

      {/* ===== 首次进入价值引导（未登录 + 首次访问自动弹出） ===== */}
      <WelcomeSheet
        open={welcomeOpen}
        onClose={closeWelcome}
        onDemoLogin={() => void refreshUser()}
        onOpenLogin={handleWelcomeOpenLogin}
      />

      {/* ===== 弹层 ===== */}
      <PoiDetailSheet
        poiId={detailOpenId}
        origin={origin}
        user={user}
        onClose={() => setDetailOpenId(null)}
        onCreateTrip={handleCreateTrip}
        onJoinTrip={handleJoinTrip}
        onOpenGuideGenerator={handleOpenGuideGenerator}
        onToggleFavorite={(poi) => void handleToggleFavorite(poi)}
        onOpenGuideDetail={(id) => {
          // 全屏攻略层(z-2050)高于详情抽屉(z-2000)：直接盖上、不关抽屉，
          // 历史层自然叠加（避免同批次 back+push 导致新层被异步 popstate 误关），返回可回到详情
          setGuideDetailId(id);
        }}
        onOpenFullChat={(tripId, title) => {
          // 同上：全屏群聊盖在详情抽屉之上，抽屉保持挂载
          setFullChat({ tripId, title });
        }}
        refreshKey={detailRefreshKey}
        highlightTripId={detailHighlightTripId}
        autoOpenCreateSignal={detailCreateSignal}
        onRequireLogin={() => requireLogin()}
      />

      <CustomPlaceSheet
        open={customPlaceOpen}
        onOpenChange={setCustomPlaceOpen}
        initialCenter={origin}
        onCreated={(poi) => {
          // 打开自定义地点详情，并直接进入发起旅行表单
          setDetailOpenId(poi.id);
          setDetailCreateSignal((s) => s + 1);
          void load();
        }}
      />

      <DecideSheet
        open={decideOpen}
        onOpenChange={setDecideOpen}
        pois={pois}
        onSelect={(id) => {
          // 关抽屉后延迟 80ms 再开详情，避免异步 history.back 弹掉新 push 的历史层
          setDecideOpen(false);
          window.setTimeout(() => setDetailOpenId(id), 80);
        }}
      />

      <GuideSheet
        open={guidePoi !== null}
        poi={guidePoi}
        user={user}
        onClose={() => setGuidePoi(null)}
        onSaved={handleGuideSaved}
        onRequireLogin={() => requireLogin()}
      />

      <CreateTripSheet
        open={tripPoi !== null}
        poi={tripPoi}
        user={user}
        onClose={() => setTripPoi(null)}
        onCreated={handleTripCreated}
        onRequireLogin={() => requireLogin()}
        onRequireRealname={(reason) => setRealnameState({ open: true, reason })}
      />

      <JoinTripSheet
        open={joinTrip !== null}
        trip={joinTrip?.trip ?? null}
        poiName={joinTrip?.poiName ?? ''}
        user={user}
        onClose={() => setJoinTrip(null)}
        onJoined={handleJoined}
        onRequireLogin={() => requireLogin()}
        onRequireRealname={(reason) => setRealnameState({ open: true, reason })}
      />

      {/* 发起旅行成功：行程摘要 + 自动生成 AI 攻略 + 分享链接 + 进群聊 */}
      <TripCreatedDialog
        open={tripCreated !== null}
        trip={tripCreated?.trip ?? null}
        poi={tripCreated?.poi ?? null}
        onClose={() => setTripCreated(null)}
        onOpenGuide={(guideId, edit) => {
          // 弹窗(z-3000)无历史层，直接关闭后打开攻略全屏层(z-2050)，详情抽屉保留在下层
          setTripCreated(null);
          setGuideAutoEdit(Boolean(edit));
          setGuideDetailId(guideId);
        }}
        onGuideLinked={() => {
          setDetailRefreshKey((k) => k + 1);
          setGuidesRefreshKey((k) => k + 1);
        }}
        onEnterChat={() => {
          const t = tripCreated?.trip;
          if (t) {
            const title = tripCreated?.poi?.name ?? '';
            setDetailOpenId(null);
            // 详情抽屉历史层关闭是异步 history.back()，延迟打开群聊避免新层被 popstate 误关
            window.setTimeout(() => setFullChat({ tripId: t.id, title }), 80);
          }
          setTripCreated(null);
        }}
      />

      <RealnameSheet
        open={realnameState.open}
        user={user}
        reason={realnameState.reason}
        onClose={() => setRealnameState({ open: false, reason: '' })}
        onVerified={() => void refreshUser()}
      />

      <LoginSheet
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLogin={handleLoginSuccess}
        onNeedBindPhone={() => {
          setLoginOpen(false);
          setBindPhoneOpen(true);
        }}
      />

      <BindPhoneSheet
        open={bindPhoneOpen}
        onClose={() => setBindPhoneOpen(false)}
        onBound={() => {
          setBindPhoneOpen(false);
          void refreshUser();
        }}
      />
      <BindPhoneSheet
        open={changePhoneOpen}
        mode="change"
        defaultPhone={user?.phone ?? ''}
        onClose={() => setChangePhoneOpen(false)}
        onBound={() => {
          setChangePhoneOpen(false);
          void refreshUser();
        }}
      />
    </main>
  );
}
