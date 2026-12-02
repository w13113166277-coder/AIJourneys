/** 前端 API 封装：统一错误处理与类型（AI旅行） */
import type {
  ChatMember,
  ChatMessageItem,
  CurrentUser,
  GeneratedGuide,
  GuideDetail,
  GuideFilters,
  GuideSummary,
  MyTripItem,
  MyReviewItem,
  OpenTripItem,
  PlazaFilters,
  PlazaSort,
  PoiCandidate,
  PoiCard,
  PoiDetail,
  TripCommentItem,
  TripSummary,
} from "./types";
import type { LatLng } from "./geo";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json", ...init?.headers } : init?.headers,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & T;
  if (!res.ok) {
    throw new ApiError(
      (data.error as string) || `请求失败 (${res.status})`,
      res.status,
      data.code as string | undefined,
      data.fields as Record<string, string> | undefined,
    );
  }
  return data;
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/* ------------------------------- 游玩点 ------------------------------- */

export interface PoisResponse {
  city: string | null;
  tab: string;
  pois: PoiCard[];
  refreshed: boolean;
}

export function fetchPois(origin: LatLng | null, city: string | null, tab: string): Promise<PoisResponse> {
  return request<PoisResponse>(
    `/api/pois${qs({ lat: origin?.lat, lng: origin?.lng, city, tab })}`,
  );
}

export function fetchPoiDetail(id: number, origin: LatLng | null): Promise<PoiDetail> {
  return request<PoiDetail>(`/api/pois/${id}${qs({ lat: origin?.lat, lng: origin?.lng })}`);
}

/** 拍照 AI 讲解：识别照片主体 → 史实/传说/观赏建议（需登录） */
export function narratePoiPhoto(poiId: number, image: string): Promise<{ markdown: string }> {
  return request(`/api/pois/${poiId}/narrate`, { method: "POST", body: JSON.stringify({ image }) });
}

/** 拍照讲解现场追问：基于讲解上下文连续问答（需登录） */
export interface NarrateTurn {
  role: "user" | "assistant";
  content: string;
}
export function askPoiNarration(
  poiId: number,
  question: string,
  context?: string | null,
  history?: NarrateTurn[],
): Promise<{ answer: string }> {
  return request(`/api/pois/${poiId}/narrate/ask`, {
    method: "POST",
    body: JSON.stringify({ question, context: context ?? null, history: history ?? [] }),
  });
}

export interface CreateCustomPoiPayload {
  name: string;
  address?: string | null;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
}

/** 用户自定义旅行地（source=custom，不进推荐流） */
export function createCustomPoi(payload: CreateCustomPoiPayload): Promise<{ poi: PoiCard }> {
  return request<{ poi: PoiCard }>("/api/pois/custom", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function favoritePoi(id: number): Promise<void> {
  await request(`/api/pois/${id}/favorite`, { method: "POST" });
}

export async function unfavoritePoi(id: number): Promise<void> {
  await request(`/api/pois/${id}/favorite`, { method: "DELETE" });
}

export async function toggleFavorite(id: number, favorited: boolean): Promise<{ favorited: boolean }> {
  if (favorited) {
    await favoritePoi(id);
  } else {
    await unfavoritePoi(id);
  }
  return { favorited };
}

/* ------------------------------- 攻略 ------------------------------- */

export interface GenerateGuidePayload {
  poi_id: number;
  travel_date: string;
  days: number;
  budget?: number | null;
  /** 出行偏好标签 key（最多 3 个，见 lib/guide-tags） */
  tags?: string[];
  /** 已确认的每日大纲（大纲先行模式，展开全文时传入） */
  outline?: string;
}

export function generateGuide(payload: GenerateGuidePayload): Promise<GeneratedGuide> {
  return request<GeneratedGuide>("/api/guides/generate", { method: "POST", body: JSON.stringify(payload) });
}

/** 快速生成每日行程大纲（大纲先行模式，确认后再展开全文） */
export function generateGuideOutline(
  payload: GenerateGuidePayload & { note?: string },
): Promise<{ outline: string }> {
  return request("/api/guides/outline", { method: "POST", body: JSON.stringify(payload) });
}

/**
 * 流式生成 AI 攻略（SSE）：onDelta 实时收到增量文本，resolve 完整结果。
 * 传入 signal 可在关闭抽屉时中止生成。
 */
export async function generateGuideStream(
  payload: GenerateGuidePayload,
  onDelta: (text: string) => void,
  signal?: AbortSignal,
): Promise<GeneratedGuide> {
  const res = await fetch("/api/guides/generate-stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || !contentType.includes("text/event-stream")) {
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new ApiError(
      (data.error as string) || `请求失败 (${res.status})`,
      res.status,
      data.code as string | undefined,
    );
  }
  if (!res.body) throw new ApiError("当前浏览器不支持流式响应", 500);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: GeneratedGuide | null = null;
  let errorMsg: string | null = null;

  const processEvent = (block: string): void => {
    let event = "message";
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (!data) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(data) as Record<string, unknown>;
    } catch {
      return;
    }
    if (event === "delta" && typeof parsed.text === "string") {
      onDelta(parsed.text);
    } else if (event === "done") {
      result = parsed as unknown as GeneratedGuide;
    } else if (event === "error") {
      errorMsg = typeof parsed.error === "string" ? parsed.error : "生成失败，请重试";
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      if (block.trim()) processEvent(block);
    }
  }
  if (errorMsg) throw new ApiError(errorMsg, 502);
  if (!result) throw new ApiError("生成中断，请重试", 502);
  return result;
}

/** 自定义攻略模板字段（服务端拼装为 markdown） */
export interface CustomGuideTemplatePayload {
  dailyPlan: string;
  transport?: string;
  accommodation?: string;
  tips?: string;
  reason?: string;
}

export interface SaveGuidePayload {
  poi_id: number;
  title: string;
  source?: "ai" | "custom";
  content?: string;
  template?: CustomGuideTemplatePayload;
  travel_date?: string | null;
  days: number;
  budget?: number | null;
  /** 是否公开到攻略广场（默认 true） */
  is_public?: boolean;
}

export function saveGuide(payload: SaveGuidePayload): Promise<{ guide: GuideDetail }> {
  return request("/api/guides", { method: "POST", body: JSON.stringify(payload) });
}

export function fetchGuide(id: number): Promise<{ guide: GuideDetail }> {
  return request(`/api/guides/${id}`);
}

/** 对话式修改攻略（自然语言指令 → 完整新 markdown） */
export function reviseGuide(markdown: string, instruction: string): Promise<{ title: string; markdown: string }> {
  return request("/api/guides/revise", { method: "POST", body: JSON.stringify({ markdown, instruction }) });
}

/** 行程应急重排结果（重排后完整 markdown + 调整说明） */
export interface ReplanResult {
  title: string;
  markdown: string;
  changes_summary: string;
}
export interface ReplanPayload {
  markdown: string;
  disruption: string;
  from_day?: number | null;
  condition?: string | null;
}
/** 行程应急重排（行中突发一键重排剩余行程，匿名可用，约 20-40 秒） */
export function replanGuide(payload: ReplanPayload): Promise<ReplanResult> {
  return request("/api/guides/replan", { method: "POST", body: JSON.stringify(payload) });
}

/** 三方案对比生成：单档方案 */
export interface GuidePlan {
  key: "save" | "comfort" | "luxury";
  label: string;
  emoji: string;
  title: string;
  markdown: string;
}

/** 三方案对比生成结果（对比表 + 推荐 + 三档完整攻略） */
export interface GuidePlansResult {
  comparison: string;
  recommended: GuidePlan["key"];
  reason: string;
  plans: GuidePlan[];
  poi_id: number;
  travel_date: string;
  days: number;
  budget: number | null;
}

/** 三方案对比生成（省钱/舒适/享受，百炼运行时，约 30-60 秒） */
export function generateGuidePlans(payload: GenerateGuidePayload): Promise<GuidePlansResult> {
  return request("/api/guides/generate-plans", { method: "POST", body: JSON.stringify(payload) });
}

/** AI 攻略体检结果 */
export interface GuideCheckupResult {
  score: number;
  summary: string;
  issues: Array<{ level: "high" | "medium" | "low"; text: string }>;
  suggestions: string[];
}

/** AI 攻略体检（需登录；健康分/问题/建议） */
export function checkupGuide(id: number): Promise<GuideCheckupResult> {
  return request(`/api/guides/${id}/checkup`, { method: "POST", body: JSON.stringify({}) });
}

/** 去哪玩决策助手（对比 2-4 个候选，百炼给出推荐 markdown） */
export interface DecidePoisPayload {
  poi_ids: number[];
  days?: number;
  budget?: number | null;
  preference?: string;
}
export function decidePois(payload: DecidePoisPayload): Promise<{ markdown: string }> {
  return request("/api/pois/decide", { method: "POST", body: JSON.stringify(payload) });
}

/** 截图变行程：识别结果（结构化模板，预填自定义攻略表单） */
export interface ImageTripTemplate {
  title: string;
  days: number;
  dailyPlan: string;
  transport: string;
  accommodation: string;
  tips: string;
  reason: string;
}
export function guideFromImage(image: string, poiName?: string): Promise<{ template: ImageTripTemplate }> {
  return request("/api/guides/from-image", { method: "POST", body: JSON.stringify({ image, poi_name: poiName }) });
}

/** 灵感图变主题攻略：审美解构 + 匹配游玩点 + 主题攻略 */
export interface InspirationVibe {
  vibe: string;
  mood: string;
  elements: string[];
  season: string;
  palette: string;
  scene_keywords: string[];
  suggested_cities: string[];
}
export interface InspirationResult {
  vibe: InspirationVibe;
  pois: Array<{ id: number; name: string; city: string; image: string | null; description: string | null }>;
  title: string | null;
  markdown: string | null;
  days: number;
  budget: number | null;
}
export function guideFromInspiration(image: string, days: number, budget?: number | null): Promise<InspirationResult> {
  return request("/api/guides/from-inspiration", {
    method: "POST",
    body: JSON.stringify({ image, days, budget: budget ?? null }),
  });
}

/** 城市主题故事漫游：城市+主题+天数 → 锚定库内游玩点 → 叙事漫游路线 */
export interface StoryWalkResult {
  city: string;
  theme: string;
  days: number;
  pois: Array<{ id: number; name: string; city: string; image: string | null; description: string | null }>;
  title: string | null;
  markdown: string | null;
}
export function storyWalk(city: string, theme: string, days: number): Promise<StoryWalkResult> {
  return request("/api/guides/story-walk", { method: "POST", body: JSON.stringify({ city, theme, days }) });
}

/** 收藏夹一键成行：多个收藏点 AI 串联多日行程（需登录） */
export interface FavoritesTripResult {
  title: string | null;
  markdown: string | null;
  pois: Array<{ id: number; name: string; city: string; image: string | null; description: string | null }>;
  days: number;
  budget: number | null;
}
export function generateFromFavorites(payload: {
  poi_ids?: number[];
  days: number;
  budget?: number | null;
  travel_date?: string;
  tags?: string[];
}): Promise<FavoritesTripResult> {
  return request("/api/guides/from-favorites", { method: "POST", body: JSON.stringify(payload) });
}

/** AI 旅行管家：多轮对话收敛出行参数，就绪后返回 spec 供流式生成攻略（需登录） */
export interface PlanTurn {
  role: "user" | "assistant";
  content: string;
}
export interface PlanSpec {
  poi_id: number;
  poi_name: string;
  city: string;
  days: number;
  travel_date: string | null;
  budget: number | null;
  tags: string[];
}
export interface PlanChatResult {
  reply: string;
  ready: boolean;
  spec: PlanSpec | null;
}
export function planChat(messages: PlanTurn[]): Promise<PlanChatResult> {
  return request("/api/guides/plan-chat", { method: "POST", body: JSON.stringify({ messages }) });
}

export function fetchMyGuides(): Promise<{ guides: GuideSummary[] }> {
  return request("/api/me/guides");
}

/** 我的评价列表 */
export function fetchMyReviews(): Promise<{ reviews: MyReviewItem[] }> {
  return request("/api/me/reviews");
}

/** 攻略广场（公开，分页；sort=score 评分最高 / likes 点赞最多 / latest 最新；可选城市/天数/来源筛选） */
export type GuideSortKey = "score" | "likes" | "latest";
export function fetchRecommendedGuides(
  page = 1,
  pageSize = 10,
  sort: GuideSortKey = "score",
  filters?: Partial<GuideFilters>,
): Promise<{
  items: GuideSummary[];
  total: number;
  page: number;
  page_size: number;
  sort: GuideSortKey;
  /** 筛选用的城市选项 */
  cities: string[];
  filters: GuideFilters;
}> {
  const qs = new URLSearchParams({ page: String(page), page_size: String(pageSize), sort });
  if (filters?.city) qs.set("city", filters.city);
  if (filters?.days) qs.set("days", String(filters.days));
  if (filters?.source) qs.set("source", filters.source);
  return request(`/api/guides/recommended?${qs.toString()}`);
}

/* ------------------------------- 攻略社交 ------------------------------- */

export interface GuideComment {
  id: number;
  guide_id: number;
  parent_id: number | null;
  content: string;
  created_at: string;
  user: { id: number; nickname: string; avatar_url: string | null } | null;
  reply_to_nickname?: string | null;
}

export function likeGuide(guideId: number): Promise<{ liked: boolean; like_count: number }> {
  return request(`/api/guides/${guideId}/like`, { method: "POST" });
}

export function unlikeGuide(guideId: number): Promise<{ liked: boolean; like_count: number }> {
  return request(`/api/guides/${guideId}/like`, { method: "DELETE" });
}

export function fetchGuideComments(guideId: number): Promise<{ items: GuideComment[]; total: number }> {
  return request(`/api/guides/${guideId}/comments`);
}

export function postGuideComment(guideId: number, content: string, parentId?: number | null): Promise<{ item: GuideComment }> {
  return request(`/api/guides/${guideId}/comments`, {
    method: "POST",
    body: JSON.stringify({ content, parent_id: parentId ?? null }),
  });
}

export function deleteGuideComment(commentId: number): Promise<{ deleted: boolean }> {
  return request(`/api/guides/comments/${commentId}`, { method: "DELETE" });
}

export interface UpdateGuidePayload {
  title?: string;
  content?: string;
  travel_date?: string | null;
  days?: number;
  budget?: number | null;
  is_public?: boolean;
}

export function updateMyGuide(id: number, payload: UpdateGuidePayload): Promise<{ guide: GuideDetail }> {
  return request(`/api/me/guides/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}

/** 攻略历史版本（AI 修改/手动编辑/回退前自动快照） */
export interface GuideVersionItem {
  id: number;
  guide_id: number;
  title: string;
  content: string;
  note: string;
  created_at: string;
}

/** AI 修改已保存攻略（仅作者；修改前自动快照旧版本） */
export function reviseMyGuide(id: number, instruction: string): Promise<{ guide: GuideDetail }> {
  return request(`/api/me/guides/${id}/revise`, { method: "POST", body: JSON.stringify({ instruction }) });
}

export function fetchGuideVersions(id: number): Promise<{ items: GuideVersionItem[] }> {
  return request(`/api/me/guides/${id}/versions`);
}

/** 一键回退到历史版本（回退前自动快照当前内容） */
export function restoreGuideVersion(id: number, versionId: number): Promise<{ guide: GuideDetail }> {
  return request(`/api/me/guides/${id}/versions/restore`, { method: "POST", body: JSON.stringify({ version_id: versionId }) });
}

/* ------------------------------- 个人资料与头像 ------------------------------- */

export function updateProfile(payload: {
  nickname?: string;
  bio?: string;
  gender?: string;
  region?: string;
}): Promise<{ user: CurrentUser }> {
  return request("/api/me/profile", { method: "PATCH", body: JSON.stringify(payload) });
}

/** 上传头像（multipart 表单） */
export async function uploadAvatar(file: File): Promise<{ user: CurrentUser; avatar_url: string }> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/me/avatar", { method: "POST", body: form });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & { user: CurrentUser; avatar_url: string };
  if (!res.ok) {
    throw new ApiError((data.error as string) || `上传失败 (${res.status})`, res.status, data.code as string | undefined);
  }
  return data;
}

/* ------------------------------- 站内通知 ------------------------------- */

export type NotificationType = "trip_join" | "trip_dissolved" | "guide_review" | "guide_comment" | "trip_reminder" | "admin";

export interface NotificationItem {
  id: number;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  actor_name: string | null;
  read_at: string | null;
  created_at: string;
}

export function fetchNotifications(page = 1, pageSize = 20): Promise<{
  items: NotificationItem[];
  total: number;
  page: number;
  page_size: number;
}> {
  return request(`/api/notifications?page=${page}&page_size=${pageSize}`);
}

export function fetchNotificationUnreadCount(): Promise<{ count: number }> {
  return request("/api/notifications/unread-count");
}

export function markNotificationRead(id: number): Promise<{ ok: boolean }> {
  return request("/api/notifications/read", { method: "POST", body: JSON.stringify({ id }) });
}

export function markAllNotificationsRead(): Promise<{ ok: boolean }> {
  return request("/api/notifications/read", { method: "POST", body: JSON.stringify({ all: true }) });
}

export function deleteNotification(id: number): Promise<{ deleted: boolean }> {
  return request(`/api/notifications/${id}`, { method: "DELETE" });
}

export async function deleteMyGuide(id: number): Promise<void> {
  await request(`/api/me/guides/${id}`, { method: "DELETE" });
}

/* ------------------------------- 旅行约伴 ------------------------------- */

export interface CreateTripPayload {
  depart_date: string;
  max_people: number;
  guide_id?: number | null;
  title?: string | null;
  note?: string | null;
  phone?: string | null;
  /** 安全提醒确认标记（须为 true，前端弹窗驱动） */
  confirmed_safety: boolean;
  /** 集合点（高德选点，必填） */
  gather_place_name: string;
  gather_lat: number;
  gather_lng: number;
  /** 集合时间（ISO 字符串，必填） */
  gather_at: string;
  /** 预算（元，选填） */
  budget?: number | null;
}

export function createTrip(poiId: number, payload: CreateTripPayload): Promise<{ trip: TripSummary; created: boolean }> {
  return request(`/api/pois/${poiId}/trips`, { method: "POST", body: JSON.stringify(payload) });
}

export function joinTrip(tripId: number, payload: { phone?: string | null; confirmed_safety: boolean }): Promise<{ trip: TripSummary; already_joined: boolean }> {
  return request(`/api/trips/${tripId}/join`, { method: "POST", body: JSON.stringify({ phone: payload.phone ?? null, confirmed_safety: payload.confirmed_safety }) });
}

export function fetchMyTrips(range?: { from?: string; to?: string }): Promise<{ trips: MyTripItem[] }> {
  const sp = new URLSearchParams();
  if (range?.from) sp.set("from", range.from);
  if (range?.to) sp.set("to", range.to);
  const qs = sp.toString();
  return request(`/api/me/trips${qs ? `?${qs}` : ""}`);
}

export function leaveTrip(tripId: number): Promise<{ left: boolean; trip_deleted: boolean }> {
  return request(`/api/me/trips/${tripId}`, { method: "DELETE" });
}

/** 约伴广场：跨游玩点的公开可加入旅行列表（未登录也可浏览） */
/** 约伴广场（公开；支持城市/出发时段/预算/剩余名额筛选与排序） */
export function fetchOpenTrips(
  query: Partial<PlazaFilters> & { sort?: PlazaSort; limit?: number } = {},
): Promise<{ items: OpenTripItem[]; cities: string[] }> {
  const qs = new URLSearchParams();
  if (query.limit) qs.set("limit", String(query.limit));
  if (query.city) qs.set("city", query.city);
  if (query.within) qs.set("within", String(query.within));
  if (query.budgetMax != null) qs.set("budget_max", String(query.budgetMax));
  if (query.minSeats != null) qs.set("min_seats", String(query.minSeats));
  if (query.sort) qs.set("sort", query.sort);
  const suffix = qs.toString();
  return request(`/api/trips${suffix ? `?${suffix}` : ""}`);
}

/** 为旅行关联攻略（仅发起人；发起旅行后自动生成的 AI 攻略挂接） */
export function linkTripGuide(tripId: number, guideId: number): Promise<{ linked: boolean }> {
  return request(`/api/me/trips/${tripId}`, { method: "PATCH", body: JSON.stringify({ guide_id: guideId }) });
}

export function fetchTripComments(tripId: number): Promise<{ comments: TripCommentItem[] }> {
  return request(`/api/trips/${tripId}/comments`);
}

export function postTripComment(tripId: number, content: string): Promise<{ comment: TripCommentItem }> {
  return request(`/api/trips/${tripId}/comments`, { method: "POST", body: JSON.stringify({ content }) });
}

/* ------------------------------- 旅行群聊 ------------------------------- */

export interface ChatFetchResponse {
  messages: ChatMessageItem[];
  members: ChatMember[];
  unread_count: number;
  trip: {
    id: number;
    creator_id: number | null;
    creator_name: string | null;
    depart_date: string;
    gather_place_name: string | null;
    gather_lat: number | null;
    gather_lng: number | null;
    gather_at: string | null;
    status: string;
    budget: number | null;
  };
}

export function fetchChatMessages(
  tripId: number,
  opts: { beforeId?: number; afterId?: number; limit?: number } = {},
): Promise<ChatFetchResponse> {
  const params = new URLSearchParams();
  if (opts.beforeId != null) params.set("before_id", String(opts.beforeId));
  if (opts.afterId != null) params.set("after_id", String(opts.afterId));
  if (opts.limit != null) params.set("limit", String(opts.limit));
  const suffix = params.size > 0 ? `?${params.toString()}` : "";
  return request(`/api/trips/${tripId}/chat/messages${suffix}`);
}

export function sendChatMessage(tripId: number, content: string): Promise<{ message: ChatMessageItem }> {
  return request(`/api/trips/${tripId}/chat/messages`, { method: "POST", body: JSON.stringify({ content }) });
}

export function markChatRead(tripId: number): Promise<{ ok: boolean; unread_count: number }> {
  return request(`/api/trips/${tripId}/chat/read`, { method: "POST", body: JSON.stringify({}) });
}

/** 删除群聊消息（本人消息；发起人可删任意） */
export function deleteChatMessage(tripId: number, messageId: number): Promise<{ ok: boolean }> {
  return request(`/api/trips/${tripId}/chat/messages/${messageId}`, { method: "DELETE" });
}

/** 向群聊 AI 旅行助手提问（提问与回复均以消息入库，全员可见） */
export function askTripAi(tripId: number, content: string): Promise<{ question: ChatMessageItem; answer: ChatMessageItem }> {
  return request(`/api/trips/${tripId}/chat/ask-ai`, { method: "POST", body: JSON.stringify({ content }) });
}

/** AI 总结群聊（要点/待办/未决问题，以助手消息入库全员可见） */
export function summarizeTripChat(tripId: number): Promise<{ message: ChatMessageItem }> {
  return request(`/api/trips/${tripId}/chat/summarize`, { method: "POST", body: JSON.stringify({}) });
}

/* ----------------------------- 旅行工具（AA/清单/预算） ----------------------------- */

export interface TripExpense {
  id: number;
  trip_id: number;
  title: string;
  amount: number;
  payer_id: number;
  payer_name: string;
  split_type: "all" | "custom";
  creator_id: number;
  created_at: string;
  member_ids: number[];
}

export interface AaSettlementMember {
  user_id: number;
  name: string;
  paid: number;
  share: number;
  balance: number;
}

export interface TripBill {
  expenses: TripExpense[];
  participants: { user_id: number; name: string }[];
  settlement: { total: number; members: AaSettlementMember[] };
}

export function fetchTripBill(tripId: number): Promise<TripBill> {
  return request(`/api/trips/${tripId}/tools/expenses`);
}

export function addTripExpense(
  tripId: number,
  payload: { title: string; amount: number; payer_id: number; split_type: "all" | "custom"; member_ids?: number[] },
): Promise<TripBill & { expense: TripExpense }> {
  return request(`/api/trips/${tripId}/tools/expenses`, { method: "POST", body: JSON.stringify(payload) });
}

export function deleteTripExpense(tripId: number, expenseId: number): Promise<TripBill> {
  return request(`/api/trips/${tripId}/tools/expenses?expense_id=${expenseId}`, { method: "DELETE" });
}

export interface ChecklistItem {
  id: number;
  trip_id: number;
  name: string;
  category: string;
  checked: boolean;
  source: "template" | "custom";
  creator_id: number | null;
  created_at: string;
}

export interface ChecklistResponse {
  items: ChecklistItem[];
  total: number;
  done: number;
}

export function fetchChecklist(tripId: number, init = false): Promise<ChecklistResponse> {
  return request(`/api/trips/${tripId}/tools/checklist${init ? "?init=1" : ""}`);
}

export function addChecklistItem(tripId: number, name: string, category?: string): Promise<{ item: ChecklistItem }> {
  return request(`/api/trips/${tripId}/tools/checklist`, { method: "POST", body: JSON.stringify({ name, category }) });
}

export function toggleChecklistItem(tripId: number, itemId: number, checked: boolean): Promise<ChecklistResponse> {
  return request(`/api/trips/${tripId}/tools/checklist`, { method: "PATCH", body: JSON.stringify({ item_id: itemId, checked }) });
}

export function deleteChecklistItem(tripId: number, itemId: number): Promise<ChecklistResponse> {
  return request(`/api/trips/${tripId}/tools/checklist?item_id=${itemId}`, { method: "DELETE" });
}

/** AI 按目的地/季节生成个性化物品清单（追加去重，返回最新清单） */
export function generateAiChecklist(tripId: number): Promise<ChecklistResponse & { added: number }> {
  return request(`/api/trips/${tripId}/tools/checklist/ai`, { method: "POST", body: JSON.stringify({}) });
}

export interface TripBudget {
  budget: number | null;
  actual_cost: number | null;
}

export function fetchTripBudget(tripId: number): Promise<TripBudget> {
  return request(`/api/trips/${tripId}/tools/budget`);
}

export function updateTripBudget(
  tripId: number,
  payload: { budget?: number | null; actual_cost?: number | null },
): Promise<TripBudget & { success: boolean }> {
  return request(`/api/trips/${tripId}/tools/budget`, { method: "PATCH", body: JSON.stringify(payload) });
}

/* ----------------------------- 公平会合点助手 ----------------------------- */

export interface FairnessMember {
  user_id: number | null;
  name: string;
  avatar_url: string | null;
  departure: { name: string; lat: number; lng: number } | null;
  duration_min: number | null;
  status: "ok" | "unset" | "unreachable";
}

export interface TripFairness {
  gather: { place_name: string | null; lat: number | null; lng: number | null; at: string | null };
  members: FairnessMember[];
  summary: {
    computed: number;
    min_min: number | null;
    max_min: number | null;
    spread_min: number | null;
    avg_min: number | null;
    verdict: "fair" | "ok" | "unfair" | "unknown";
    suggestion: string;
  };
}

export function fetchTripFairness(tripId: number): Promise<TripFairness> {
  return request(`/api/trips/${tripId}/tools/fairness`);
}

/** 设置/清空我的出发点（place_name=null 清空） */
export function setTripDeparture(
  tripId: number,
  point: { place_name: string; lat: number; lng: number } | null,
): Promise<{ ok: boolean }> {
  return request(`/api/trips/${tripId}/departure`, {
    method: "PATCH",
    body: JSON.stringify(point ?? { place_name: null, lat: null, lng: null }),
  });
}

/* ----------------------------- 行后旅行回忆录 ----------------------------- */

export interface TripMemoryStats {
  poi_name: string;
  city: string | null;
  depart_date: string;
  participant_count: number;
  total_cost: number;
  per_person: number;
  budget: number | null;
  ratings: { good: number; neutral: number; bad: number };
  message_count: number;
}
export interface TripMemoryResult {
  title: string;
  markdown: string;
  stats: TripMemoryStats;
}
/** 行后旅行回忆录（仅参与者；行程结束后才可生成，约 20-40 秒） */
export function generateTripMemory(tripId: number): Promise<TripMemoryResult> {
  return request(`/api/trips/${tripId}/memory`, { method: "POST", body: JSON.stringify({}) });
}

/** 已保存的回忆录（每个旅行一份，重复保存覆盖） */
export interface SavedTripMemory {
  trip_id: number;
  title: string;
  markdown: string;
  stats: TripMemoryStats | null;
  saved_by: number | null;
  created_at: string;
  updated_at: string;
}

/** 读取已保存的回忆录（未保存返回 null） */
export function fetchTripMemory(tripId: number): Promise<{ memory: SavedTripMemory | null }> {
  return request(`/api/trips/${tripId}/memory`);
}

/** 保存/覆盖回忆录（仅参与者；行程结束后才可保存） */
export function saveTripMemory(
  tripId: number,
  payload: { title: string; markdown: string; stats?: TripMemoryStats | null },
): Promise<{ memory: SavedTripMemory }> {
  return request(`/api/trips/${tripId}/memory`, { method: "PUT", body: JSON.stringify(payload) });
}

/* ------------------------------- 收藏 ------------------------------- */

export function fetchMyFavorites(origin: LatLng | null): Promise<{ items: PoiCard[]; ids: number[] }> {
  return request(`/api/me/favorites${qs({ lat: origin?.lat, lng: origin?.lng })}`);
}

/* ------------------------------- 搜索定位 ------------------------------- */

export interface SearchPoiResponse {
  configured: boolean;
  results: PoiCandidate[];
  error?: string;
}

export function searchPoiCandidates(q: string): Promise<SearchPoiResponse> {
  return request(`/api/search/poi${qs({ q })}`);
}

/* ----------------------------- 集合点周边推荐 ----------------------------- */

export interface GatherAroundResponse {
  configured: boolean;
  results: import("./types").GatherCandidate[];
  error?: string;
}

export function recommendGatherCandidates(
  origin: LatLng,
  radius?: number,
): Promise<GatherAroundResponse> {
  return request(`/api/search/gather-around${qs({ lat: origin.lat, lng: origin.lng, radius })}`);
}

/* ------------------------------- 地图配置 ------------------------------- */

export interface MapConfig {
  provider: string;
  enabled: boolean;
  key: string | null;
  securityCode: string | null;
}

export function fetchMapConfig(): Promise<MapConfig> {
  return request("/api/map/config");
}

/* ------------------------------- 登录 ------------------------------- */

export interface AuthConfig {
  login_mode: "simulate" | "sms";
  simulate_login: boolean;
  /** 用户名密码登录（已移除） */
  password_login?: boolean;
  /** 支付宝登录入口开关：已配置时自动启用 */
  alipay_login_enabled?: boolean;
  /** 支付宝登录配置状态（configured=false 时入口降级提示） */
  alipay?: { configured: boolean; mock: boolean };
  /** 发起/参加旅行实名认证要求开关 */
  realname_required?: boolean;
  /** 短信验证码登录入口开关 */
  sms_login?: boolean;
  sms?: { configured: boolean; mock: boolean };
}

export interface SmsSendResult {
  sent: boolean;
  mock: boolean;
  retry_after: number;
  dev_code?: string;
}

/** 发送短信验证码（mock 模式会回 dev_code 便于开发联调）；scenario 可选 login|register|forgot|change */
export function sendSmsCode(phone: string, scenario?: string): Promise<SmsSendResult> {
  return request("/api/auth/sms/send", {
    method: "POST",
    body: JSON.stringify({ phone, ...(scenario ? { scenario } : {}) }),
  });
}

/** 校验短信验证码并登录（首次自动注册） */
export function verifySmsCode(phone: string, code: string): Promise<{ user: CurrentUser }> {
  return request("/api/auth/sms/verify", { method: "POST", body: JSON.stringify({ phone, code }) });
}

/** 微信/支付宝登录后绑定手机号（需登录；校验短信验证码） */
export function bindPhone(phone: string, code: string): Promise<{ ok: boolean; phone: string }> {
  return request("/api/auth/bind-phone", { method: "POST", body: JSON.stringify({ phone, code }) });
}

export interface ReviewResult {
  trip_id: number;
  guide_id: number;
  rating: "good" | "neutral" | "bad";
  guide_score: number;
  creator_points: number;
  creator_level: number;
  creator_banned_until: string | null;
}

/** 对旅行关联攻略评价（需为参与者，可改评） */
export function reviewTrip(tripId: number, rating: "good" | "neutral" | "bad"): Promise<ReviewResult> {
  return request(`/api/trips/${tripId}/review`, { method: "POST", body: JSON.stringify({ rating }) });
}

export function fetchAuthConfig(): Promise<AuthConfig> {
  return request("/api/auth/config");
}

export interface DevLoginPayload {
  dev_key: string;
  nickname: string;
  phone?: string;
  avatar_url?: string;
}

export function devLogin(payload: DevLoginPayload): Promise<{ user: CurrentUser }> {
  return request("/api/auth/dev-login", { method: "POST", body: JSON.stringify(payload) });
}

/** 一键体验（演示模式）：免注册登录为「演示用户」，幂等补齐演示数据 */
export function demoLogin(): Promise<{ user: CurrentUser }> {
  return request("/api/auth/demo-login", { method: "POST" });
}

export interface RealnameStartResult {
  mode: "api";
  verified: boolean;
}

/** 发起实名认证（阿里云市场「身份证二要素」核验，姓名+身份证号一致即完成） */
export function startRealname(realName: string, certNo: string): Promise<RealnameStartResult> {
  return request("/api/realname/start", {
    method: "POST",
    body: JSON.stringify({ real_name: realName, cert_no: certNo }),
  });
}

/** 跳转到支付宝授权登录（整页跳转） */
export function gotoAlipayLogin(redirect?: string, agreed?: boolean): void {
  const params = new URLSearchParams();
  if (redirect) params.set("redirect", redirect);
  if (agreed) params.set("agreed", "1");
  const q = params.toString();
  window.location.href = `/api/auth/alipay/authorize${q ? `?${q}` : ""}`;
}

/** 获取支付宝 App 授权 authInfo（原生 SDK 唤起支付宝授权用） */
export async function fetchAlipayAuthInfo(): Promise<{ auth_info: string; target_id: string }> {
  return request("/api/auth/alipay/app-auth");
}

/** 支付宝 App 授权登录：auth_code 换会话（原生授权回调后用） */
export async function alipayAppLogin(authCode: string): Promise<{ ok: boolean; need_bind_phone: boolean; user: CurrentUser }> {
  return request("/api/auth/alipay/app-auth", {
    method: "POST",
    body: JSON.stringify({ auth_code: authCode }),
  });
}

export function fetchMe(): Promise<{ user: CurrentUser | null }> {
  return request("/api/auth/me");
}

export async function logout(): Promise<void> {
  await request("/api/auth/logout", { method: "POST" });
}

/** 注销账号（删除全部个人数据 + 退出登录） */
export async function deleteAccount(): Promise<void> {
  await request("/api/me/account", { method: "DELETE" });
}
