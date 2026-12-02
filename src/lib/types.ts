/** 前端共享类型：与服务端 API 返回结构对齐（AI旅行：飞猪 POI + 攻略 + 约伴） */

export interface PoiCard {
  id: number;
  poi_id: string | null;
  name: string;
  address: string | null;
  city: string;
  category: string | null;
  category_tab: string;
  description: string | null;
  lat: number | null;
  lng: number | null;
  image: string | null;
  price: number | null;
  price_text: string | null;
  jump_url: string | null;
  poi_level: number | null;
  free: boolean | null;
  rank: string | null;
  distance_km?: number;
  trip_count?: number;
  participant_count?: number;
  favorited?: boolean;
  /** 数据来源：flyai 推荐 / custom 用户自定义 */
  source?: string;
}

export interface TripParticipantPreview {
  id: number;
  name: string;
  avatar_url: string | null;
}

export interface TripSummary {
  id: number;
  poi_id: number;
  guide_id: number | null;
  title: string | null;
  depart_date: string;
  max_people: number;
  status: "open" | "closed";
  note: string | null;
  creator_name: string;
  creator_level?: number;
  /** 发起人是否已完成实名认证 */
  creator_realname_verified?: boolean;
  guide_score?: number | null;
  /** 集合点（发起时必填，高德选点快照） */
  gather_place_name?: string | null;
  gather_lat?: number | null;
  gather_lng?: number | null;
  /** 集合时间（ISO 字符串） */
  gather_at?: string | null;
  /** 预算（元，发起时选填） */
  budget?: number | null;
  participant_count: number;
  participants: TripParticipantPreview[];
  joined?: boolean;
  is_creator?: boolean;
}

/** 约伴广场：跨游玩点的「可加入」旅行（公开列表） */
export interface OpenTripItem {
  trip_id: number;
  poi_id: number;
  poi_name: string;
  poi_image: string | null;
  city: string;
  depart_date: string;
  max_people: number;
  participant_count: number;
  creator_name: string;
  creator_level: number;
  gather_place_name: string | null;
  gather_at: string | null;
  budget: number | null;
  joined: boolean;
  is_creator: boolean;
}

export interface GuideAuthor {
  id: number;
  nickname: string;
  avatar_url: string | null;
}

export type GuideSource = "ai" | "custom";

/** 攻略广场筛选：城市 / 天数 / 来源（null = 不限） */
export interface GuideFilters {
  city: string | null;
  /** 1/2/3 天，或 "4+" 表示 4 天及以上 */
  days: 1 | 2 | 3 | "4+" | null;
  source: GuideSource | null;
}

/** 约伴广场排序：出发日期最近 / 最新发布 */
export type PlazaSort = "date" | "newest";

/** 约伴广场筛选（null = 不限） */
export interface PlazaFilters {
  city: string | null;
  /** 出发时段：7/30 天内 */
  within: 7 | 30 | null;
  /** 预算上限（元/人） */
  budgetMax: number | null;
  /** 最少剩余名额 */
  minSeats: number | null;
}

export interface GuideSummary {
  id: number;
  poi_id: number;
  title: string;
  source: GuideSource;
  score: number;
  travel_date: string | null;
  days: number;
  budget: number | null;
  created_at: string;
  author: GuideAuthor | null;
  poi_name?: string;
  poi_image?: string | null;
  poi_city?: string;
  /** 是否公开到攻略广场 */
  is_public: boolean;
  /** 点赞数 */
  like_count: number;
  /** 评论数 */
  comment_count: number;
  /** active 正常 / removed 管理员下架（下架仅作者可见） */
  status?: string;
  /** 当前登录用户是否已点赞 */
  liked?: boolean;
}

export interface GuideDetail extends GuideSummary {
  content: string;
}

export interface PoiDetail extends PoiCard {
  trips: TripSummary[];
  guides: GuideSummary[];
}

export interface MyTripItem {
  trip_id: number;
  poi_id: number;
  poi_name: string;
  poi_image: string | null;
  city: string;
  depart_date: string;
  max_people: number;
  status: string;
  participant_count: number;
  is_creator: boolean;
  guide_id: number | null;
  guide_title?: string | null;
  guide_score?: number | null;
  creator_name?: string;
  my_rating?: ReviewRatingValue | null;
  trip_status: "upcoming" | "past";
  /** 集合点与集合时间 */
  gather_place_name?: string | null;
  gather_at?: string | null;
  /** 预算与实际花费（元） */
  budget?: number | null;
  actual_cost?: number | null;
  /** 群聊未读消息数 */
  unread_count?: number;
  /** 最新一条未读消息预览（用于桌面/锁屏通知展示，无未读时为 null） */
  last_message?: { sender_name: string; content: string } | null;
}

/** 群聊消息 */
export interface ChatMessageItem {
  id: number;
  trip_id: number;
  content: string;
  created_at: string;
  user: GuideAuthor;
  /** AI 旅行助手发送的消息 */
  is_ai?: boolean;
}

/** 群聊成员 */
export interface ChatMember {
  id: number;
  user_id: number | null;
  name: string;
  avatar_url: string | null;
  joined_at: string;
}

export type ReviewRatingValue = "good" | "neutral" | "bad";

/** 我的评价列表项（攻略评价） */
export interface MyReviewItem {
  id: number;
  guide_id: number;
  guide_title: string;
  poi_name: string | null;
  rating: ReviewRatingValue;
  guide_score: number;
  created_at: string;
}

export interface TripCommentItem {
  id: number;
  content: string;
  created_at: string;
  user: GuideAuthor | null;
}

export interface SessionUserInfo {
  id: number;
  nickname: string;
  avatar_url: string | null;
  /** 个性签名 */
  bio?: string | null;
  /** 性别（male/female/secret） */
  gender?: string | null;
  /** 地区 */
  region?: string | null;
  phone: string | null;
  username?: string | null;
  /** 实名认证状态与脱敏信息 */
  real_name_verified?: boolean;
  real_name_masked?: string | null;
  real_name_mock?: boolean;
  real_name_verified_at?: string | null;
  points?: number;
  level?: number;
  create_trip_banned_until?: string | null;
  /** 已同意的协议版本与同意时间（未同意为 null） */
  agreement_version?: string | null;
  agreed_at?: string | null;
  /** 演示模式账号（一键体验登录的「演示用户」） */
  is_demo?: boolean;
}

/** 当前登录用户（hooks/组件使用） */
export type CurrentUser = SessionUserInfo;

/** 地点搜索候选（高德 POI） */
export interface PoiCandidate {
  name: string;
  address: string;
  city: string;
  district?: string;
  lat: number;
  lng: number;
}

/** 集合点周边推荐候选（比普通候选多距离信息，米） */
export interface GatherCandidate {
  name: string;
  address: string;
  city: string;
  district?: string;
  lat: number;
  lng: number;
  distance_m?: number;
}

/** 生成攻略的返回（未保存） */
export interface GeneratedGuide {
  title: string;
  markdown: string;
  poi_id: number;
  travel_date: string;
  days: number;
  budget: number | null;
}
