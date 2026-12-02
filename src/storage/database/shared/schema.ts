import { pgTable, serial, timestamp, varchar, text, date, integer, numeric, boolean, jsonb, primaryKey, uniqueIndex, index } from "drizzle-orm/pg-core"

export const healthCheck = pgTable("health_check", {
  id: serial().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow(),
});

/**
 * 用户表：登录用户（模拟登录 dev: 前缀 openid / 微信 snsapi_userinfo）
 * 手机号 H5 授权拿不到，首次报名/发起时填写并绑定
 */
export const users = pgTable(
  "users",
  {
    id: serial().primaryKey(),
    openid: varchar("openid", { length: 64 }).notNull(),
    unionid: varchar("unionid", { length: 64 }),
    nickname: varchar("nickname", { length: 64 }).notNull(),
    avatar_url: text("avatar_url"),
    phone: varchar("phone", { length: 32 }),
    username: varchar("username", { length: 32 }),
    password_hash: varchar("password_hash", { length: 256 }),
    real_name_verified: boolean("real_name_verified").notNull().default(false),
    real_name: varchar("real_name", { length: 64 }),
    real_name_cert_no: varchar("real_name_cert_no", { length: 64 }),
    real_name_mock: boolean("real_name_mock").notNull().default(false),
    real_name_verified_at: timestamp("real_name_verified_at", { withTimezone: true, mode: "string" }),
    points: integer("points").notNull().default(0),
    create_trip_banned_until: timestamp("create_trip_banned_until", { withTimezone: true, mode: "string" }),
    agreement_version: varchar("agreement_version", { length: 32 }),
    agreed_at: timestamp("agreed_at", { withTimezone: true, mode: "string" }),
    /** 个性签名（可选） */
    bio: varchar("bio", { length: 140 }),
    /** 性别 male/female/secret（可选） */
    gender: varchar("gender", { length: 16 }),
    /** 地区（可选，自由文本） */
    region: varchar("region", { length: 64 }),
    /** 头像对象存储 key（avatar_url 存 30 天签名 URL，过期前由 me 接口滑动刷新） */
    avatar_key: text("avatar_key"),
    /** 账号状态：active 正常 / disabled 管理员禁用 */
    status: text("status").notNull().default("active"),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
    last_login_at: timestamp("last_login_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("users_openid_idx").on(table.openid),
    index("users_unionid_idx").on(table.unionid),
    uniqueIndex("users_username_idx").on(table.username),
  ]
);

/**
 * 登录会话表：cookie 存明文 token，库中只存 sha256 摘要；过期即失效
 */
export const authSessions = pgTable(
  "auth_sessions",
  {
    id: serial().primaryKey(),
    token_hash: varchar("token_hash", { length: 64 }).notNull(),
    user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    user_agent: varchar("user_agent", { length: 256 }),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
    expires_at: timestamp("expires_at", { withTimezone: true, mode: "string" }).notNull(),
  },
  (table) => [
    uniqueIndex("auth_sessions_token_hash_idx").on(table.token_hash),
    index("auth_sessions_user_id_idx").on(table.user_id),
  ]
);

/**
 * 游玩点表（核心实体）：飞猪 AI 推荐的 POI 规范化入库
 * - poi_id 为飞猪侧 ID（search_poi 返回的 id），用于幂等 upsert
 * - 坐标统一 GCJ-02（飞猪返回≈WGS84，入库前经 wgs84ToGcj02 转换）
 * - category 为飞猪原始分类（历史古迹/山湖田园/公园乐园…），category_tab 为用户端展示分组
 */
export const pois = pgTable(
  "pois",
  {
    id: serial().primaryKey(),
    poi_id: varchar("poi_id", { length: 64 }),
    name: varchar("name", { length: 128 }).notNull(),
    address: varchar("address", { length: 256 }),
    city: varchar("city", { length: 64 }).notNull(),
    category: varchar("category", { length: 64 }),
    category_tab: varchar("category_tab", { length: 32 }).notNull().default("自然风光"),
    description: text("description"),
    lat: numeric("lat", { precision: 10, scale: 6 }),
    lng: numeric("lng", { precision: 10, scale: 6 }),
    image: text("image"),
    price: numeric("price", { precision: 10, scale: 2 }),
    price_text: varchar("price_text", { length: 64 }),
    jump_url: text("jump_url"),
    poi_level: integer("poi_level"),
    free: boolean("free"),
    rank: varchar("rank", { length: 128 }),
    ticket_name: varchar("ticket_name", { length: 256 }),
    source: varchar("source", { length: 32 }).notNull().default("flyai"),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
    updated_at: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("pois_poi_id_idx").on(table.poi_id),
    uniqueIndex("pois_name_city_idx").on(table.name, table.city),
    index("pois_city_idx").on(table.city),
    index("pois_category_tab_idx").on(table.category_tab),
  ]
);

/**
 * 游玩攻略表：AI 生成、用户保存的攻略（markdown 内容）
 * 关联游玩点 + 作者；保存必须登录
 */
export const guides = pgTable(
  "guides",
  {
    id: serial().primaryKey(),
    poi_id: integer("poi_id").notNull().references(() => pois.id, { onDelete: "cascade" }),
    user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 128 }).notNull(),
    content: text("content").notNull(),
    source: varchar("source", { length: 16 }).notNull().default("ai"),
    score: integer("score").notNull().default(0),
    travel_date: date("travel_date"),
    days: integer("days").notNull().default(1),
    budget: integer("budget"),
    /** 是否公开到攻略广场（私密仅自己可见） */
    is_public: boolean("is_public").notNull().default(true),
    /** 点赞数冗余计数（guide_likes 为事实源，写入时联动维护） */
    like_count: integer("like_count").notNull().default(0),
    /** 评论数冗余计数（guide_comments 为事实源，写入时联动维护） */
    comment_count: integer("comment_count").notNull().default(0),
    /** 内容状态：active 正常 / removed 管理员下架 */
    status: text("status").notNull().default("active"),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    index("guides_poi_id_idx").on(table.poi_id),
    index("guides_user_id_idx").on(table.user_id),
  ]
);

/**
 * 旅行计划表：基于游玩点（可选关联攻略）发起的约伴出行
 * 同一游玩点同一出发日期同一发起人只有一条（重复发起并入）
 */
export const trips = pgTable(
  "trips",
  {
    id: serial().primaryKey(),
    poi_id: integer("poi_id").notNull().references(() => pois.id, { onDelete: "cascade" }),
    guide_id: integer("guide_id").references(() => guides.id, { onDelete: "set null" }),
    creator_id: integer("creator_id").references(() => users.id, { onDelete: "set null" }),
    creator_name: varchar("creator_name", { length: 64 }).notNull(),
    creator_contact: varchar("creator_contact", { length: 128 }).notNull(),
    title: varchar("title", { length: 128 }),
    depart_date: date("depart_date").notNull(),
    max_people: integer("max_people").notNull().default(6),
    note: text("note"),
    status: varchar("status", { length: 16 }).notNull().default("open"),
    /** 集合点名称（高德选点快照） */
    gather_place_name: varchar("gather_place_name", { length: 120 }),
    /** 集合点坐标（GCJ-02） */
    gather_lat: numeric("gather_lat", { precision: 10, scale: 6 }),
    gather_lng: numeric("gather_lng", { precision: 10, scale: 6 }),
    /** 集合时间 */
    gather_at: timestamp("gather_at", { withTimezone: true, mode: "string" }),
    /** 预算（元，发起时选填） */
    budget: integer("budget"),
    /** 实际花费（元，参与者共同记账汇总外的自填总计；AA 费用另存 trip_expenses） */
    actual_cost: integer("actual_cost"),
    /** 出发提醒是否已发送（幂等，前 1 天通知） */
    reminder_sent: boolean("reminder_sent").notNull().default(false),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("trips_poi_date_creator_idx").on(table.poi_id, table.depart_date, table.creator_id),
    index("trips_poi_id_idx").on(table.poi_id),
    index("trips_depart_date_idx").on(table.depart_date),
  ]
);

/**
 * 旅行参与者表：发起时发起人自动写入一条；同一旅行内同一用户不可重复参加（幂等）
 * name/contact/avatar_url 为报名时快照
 */
export const tripParticipants = pgTable(
  "trip_participants",
  {
    id: serial().primaryKey(),
    trip_id: integer("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    user_id: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    name: varchar("name", { length: 64 }).notNull(),
    contact: varchar("contact", { length: 128 }).notNull(),
    avatar_url: text("avatar_url"),
    /** 群聊最近已读时间（未读数 = 该时间之后且非本人发送的消息数） */
    last_read_at: timestamp("last_read_at", { withTimezone: true, mode: "string" }),
    /** 公平会合点助手：成员出发点（GCJ-02，选填） */
    depart_place_name: varchar("depart_place_name", { length: 120 }),
    depart_lat: numeric("depart_lat", { precision: 10, scale: 6 }),
    depart_lng: numeric("depart_lng", { precision: 10, scale: 6 }),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("trip_participants_trip_user_idx").on(table.trip_id, table.user_id),
    index("trip_participants_user_id_idx").on(table.user_id),
    index("trip_participants_trip_id_idx").on(table.trip_id),
  ]
);

/**
 * 旅行群聊消息表：旅行创建即视为建群（复用 trips 作为群聊实体，参与者即群成员）
 * 仅参与者可读可发（API 层校验）；删旅行/删用户级联清理
 */
export const chatMessages = pgTable(
  "chat_messages",
  {
    id: serial().primaryKey(),
    trip_id: integer("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    content: varchar("content", { length: 500 }).notNull(),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    index("chat_messages_trip_id_idx").on(table.trip_id),
    index("chat_messages_trip_id_id_idx").on(table.trip_id, table.id),
    index("chat_messages_user_id_idx").on(table.user_id),
  ]
);

/**
 * 收藏表：用户的游玩点愿望清单（唯一约束保证收藏接口幂等）
 */
export const favorites = pgTable(
  "favorites",
  {
    id: serial().primaryKey(),
    user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    poi_id: integer("poi_id").notNull().references(() => pois.id, { onDelete: "cascade" }),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("favorites_user_poi_idx").on(table.user_id, table.poi_id),
    index("favorites_user_id_idx").on(table.user_id),
    index("favorites_poi_id_idx").on(table.poi_id),
  ]
);

/**
 * 旅行留言表：旅行计划的留言板
 * 仅该旅行的参与者可查看与发表（API 层校验）；删旅行/删用户级联清理
 */
export const tripComments = pgTable(
  "trip_comments",
  {
    id: serial().primaryKey(),
    trip_id: integer("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    index("trip_comments_trip_id_idx").on(table.trip_id),
    index("trip_comments_user_id_idx").on(table.user_id),
  ]
);

/**
 * 攻略评价表：旅行参与者对「该旅行关联攻略」的评价
 * rating good(+10)/neutral(0)/bad(-10)；同一成员对同一旅行同一攻略仅一条（可改评）
 * 评价变动同步折算 guides.score 与发起人 users.points
 */
export const guideReviews = pgTable(
  "guide_reviews",
  {
    id: serial().primaryKey(),
    guide_id: integer("guide_id").notNull().references(() => guides.id, { onDelete: "cascade" }),
    trip_id: integer("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    reviewer_id: integer("reviewer_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    rating: varchar("rating", { length: 16 }).notNull(),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
    updated_at: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("guide_reviews_guide_trip_reviewer_idx").on(table.guide_id, table.trip_id, table.reviewer_id),
    index("guide_reviews_trip_id_idx").on(table.trip_id),
    index("guide_reviews_reviewer_id_idx").on(table.reviewer_id),
  ]
);

/**
 * 短信验证码表：手机号登录的一次性验证码
 * 60s 重发间隔 / 单号每日上限 / 5 分钟有效期 / 错误尝试限次 / 消费后置 consumed_at
 */
export const smsCodes = pgTable(
  "sms_codes",
  {
    id: serial().primaryKey(),
    phone: varchar("phone", { length: 20 }).notNull(),
    code: varchar("code", { length: 10 }).notNull(),
    mock: boolean("mock").notNull().default(false),
    attempts: integer("attempts").notNull().default(0),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
    expires_at: timestamp("expires_at", { withTimezone: true, mode: "string" }).notNull(),
    consumed_at: timestamp("consumed_at", { withTimezone: true, mode: "string" }),
  },
  (table) => [
    index("sms_codes_phone_created_idx").on(table.phone, table.created_at),
  ]
);

/**
 * 系统配置表：后台可改的持久化配置项
 * 已知 key：admin_username / admin_password_hash / amap_js_key / amap_security_code /
 *           amap_service_key / flyai_api_key / alisms_access_key_id / alisms_access_key_secret /
 *           alisms_sign_name / alisms_template_login / alisms_template_register /
 *           alisms_template_forgot / alisms_template_change
 */
export const appSettings = pgTable(
  "app_settings",
  {
    key: varchar("key", { length: 64 }).primaryKey(),
    value: text("value"),
    description: varchar("description", { length: 256 }),
    updated_at: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  }
);

/**
 * 管理后台登录会话：cookie 存明文 token，库中存 sha256 摘要，退出登录即删行（可吊销）
 */
export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: serial().primaryKey(),
    token_hash: varchar("token_hash", { length: 64 }).notNull(),
    username: varchar("username", { length: 64 }).notNull(),
    user_agent: varchar("user_agent", { length: 256 }),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
    expires_at: timestamp("expires_at", { withTimezone: true, mode: "string" }).notNull(),
  },
  (table) => [
    uniqueIndex("admin_sessions_token_hash_idx").on(table.token_hash),
    index("admin_sessions_expires_at_idx").on(table.expires_at),
  ]
);

/**
 * 站内通知表：有人加入我的旅行 / 旅行被解散 / 攻略被评价 / 攻略被评论
 * type: trip_join / trip_dissolved / guide_review / guide_comment
 * link 为前端落地参数串（如 "?poi=12&trip=3"、"?guide=5"），无跳转目标时为 null
 */
export const notifications = pgTable(
  "notifications",
  {
    id: serial().primaryKey(),
    user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 32 }).notNull(),
    title: varchar("title", { length: 128 }).notNull(),
    body: varchar("body", { length: 256 }),
    link: varchar("link", { length: 128 }),
    actor_name: varchar("actor_name", { length: 64 }),
    read_at: timestamp("read_at", { withTimezone: true, mode: "string" }),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    index("notifications_user_id_idx").on(table.user_id),
    index("notifications_user_created_idx").on(table.user_id, table.created_at),
  ]
);

/**
 * 攻略点赞表：唯一约束 (guide_id, user_id) 防重复点赞；guides.like_count 冗余计数联动
 */
export const guideLikes = pgTable(
  "guide_likes",
  {
    id: serial().primaryKey(),
    guide_id: integer("guide_id").notNull().references(() => guides.id, { onDelete: "cascade" }),
    user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("guide_likes_guide_user_idx").on(table.guide_id, table.user_id),
    index("guide_likes_user_id_idx").on(table.user_id),
  ]
);

/**
 * 攻略评论表：parent_id 指向同攻略下的顶层评论（简单一层回复）；guides.comment_count 冗余计数联动
 */
export const guideComments = pgTable(
  "guide_comments",
  {
    id: serial().primaryKey(),
    guide_id: integer("guide_id").notNull().references(() => guides.id, { onDelete: "cascade" }),
    user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    parent_id: integer("parent_id"),
    content: varchar("content", { length: 500 }).notNull(),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    index("guide_comments_guide_id_idx").on(table.guide_id),
    index("guide_comments_user_id_idx").on(table.user_id),
  ]
);

/**
 * 攻略历史版本表：AI 修改 / 手动编辑 / 回退前自动快照（append-only）
 * note 记录快照来源（如「AI 修改：…」「手动编辑」「回退前自动备份」）
 */
export const guideVersions = pgTable(
  "guide_versions",
  {
    id: serial().primaryKey(),
    guide_id: integer("guide_id").notNull().references(() => guides.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 128 }).notNull(),
    content: text("content").notNull(),
    note: varchar("note", { length: 200 }).notNull().default(""),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [index("guide_versions_guide_id_idx").on(table.guide_id)]
);

/**
 * 旅行费用（AA 分摊）表：参与者共同记账
 * amount 分为整数（元）；payer_id 实际付款人；分摊方式 all=全员均摊 / custom=指定成员均摊
 * 自定义分摊成员存 trip_expense_members；删除费用级联删分摊成员
 */
export const tripExpenses = pgTable(
  "trip_expenses",
  {
    id: serial().primaryKey(),
    trip_id: integer("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 64 }).notNull(),
    /** 金额（元，整数） */
    amount: integer("amount").notNull(),
    payer_id: integer("payer_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    payer_name: varchar("payer_name", { length: 64 }).notNull(),
    /** all=全员均摊；custom=按 trip_expense_members 指定人均摊 */
    split_type: varchar("split_type", { length: 16 }).notNull().default("all"),
    creator_id: integer("creator_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    index("trip_expenses_trip_id_idx").on(table.trip_id),
  ]
);

/** 费用分摊成员表（split_type=custom 时生效；all 时不写行，按当时参与者动态计算） */
export const tripExpenseMembers = pgTable(
  "trip_expense_members",
  {
    expense_id: integer("expense_id").notNull().references(() => tripExpenses.id, { onDelete: "cascade" }),
    user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [
    // 与 database/init.sql 保持一致：复合主键 (expense_id, user_id)，无 id/trip_id/created_at 列
    primaryKey({ columns: [table.expense_id, table.user_id] }),
    index("trip_expense_members_user_id_idx").on(table.user_id),
  ]
);

/**
 * 旅行物品清单表：旅行级共享清单
 * source template=常用模板初始化项 / custom=用户自定义；checked 为全体勾选状态（共享清单）
 */
export const tripChecklistItems = pgTable(
  "trip_checklist_items",
  {
    id: serial().primaryKey(),
    trip_id: integer("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 64 }).notNull(),
    category: varchar("category", { length: 32 }).notNull().default("其他"),
    checked: boolean("checked").notNull().default(false),
    source: varchar("source", { length: 16 }).notNull().default("custom"),
    creator_id: integer("creator_id").references(() => users.id, { onDelete: "set null" }),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [
    index("trip_checklist_items_trip_id_idx").on(table.trip_id),
    // 同一旅行下同名物品唯一：配合 upsert(ignoreDuplicates) 防止并发初始化产生重复项
    uniqueIndex("trip_checklist_items_trip_name_idx").on(table.trip_id, table.name),
  ]
);

/**
 * 旅行回忆录表：行程结束后 AI 生成、参与者可保存的图文回忆
 * 每个旅行仅保留一份（trip_id 唯一），重新生成后可覆盖保存；stats 保存生成时的数据快照
 */
export const tripMemories = pgTable(
  "trip_memories",
  {
    id: serial().primaryKey(),
    trip_id: integer("trip_id").notNull().references(() => trips.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    markdown: text("markdown").notNull(),
    stats: jsonb("stats"),
    saved_by: integer("saved_by").references(() => users.id, { onDelete: "set null" }),
    created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
    updated_at: timestamp("updated_at", { withTimezone: true, mode: "string" }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("trip_memories_trip_id_key").on(table.trip_id)]
);
