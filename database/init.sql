-- =====================================================================
-- AI旅行 · 数据库初始化脚本（PostgreSQL 14+，推荐 16）
-- 说明：全量建表 + 索引 + 外键，幂等可重复执行（IF NOT EXISTS）。
-- 用法：psql "$DATABASE_URL" -f database/init.sql
-- =====================================================================

BEGIN;

-- ---------- 健康检查 ----------
CREATE TABLE IF NOT EXISTS health_check (
  id          serial PRIMARY KEY,
  updated_at  timestamptz DEFAULT now()
);

-- ---------- 用户表 ----------
-- openid 命名空间：user:用户名 / alipay:支付宝user_id / phone:手机号 / dev:模拟登录 / 微信openid
CREATE TABLE IF NOT EXISTS users (
  id                       serial PRIMARY KEY,
  openid                   varchar(64)  NOT NULL,
  unionid                  varchar(64),
  nickname                 varchar(64)  NOT NULL,
  avatar_url               text,
  phone                    varchar(32),
  username                 varchar(32),                 -- 用户名密码登录（唯一，可空）
  password_hash            varchar(256),                -- scrypt$<salt hex>$<hash hex>
  real_name_verified       boolean      NOT NULL DEFAULT false,
  real_name                varchar(64),                 -- 服务端存储，输出脱敏「张*」
  real_name_cert_no        varchar(64),                 -- 仅服务端存储，任何接口不返回
  real_name_mock           boolean      NOT NULL DEFAULT false,
  real_name_verified_at    timestamptz,
  points                   integer      NOT NULL DEFAULT 0,   -- 积分（好评+10/差评-10 等额联动）
  create_trip_banned_until timestamptz,                     -- 禁发起截止（积分<0 触发 30 天）
  bio                      varchar(140),                     -- 个性签名
  gender                   varchar(16),                      -- male | female | secret
  region                   varchar(64),                      -- 地区
  avatar_key               text,                             -- 对象存储 key（avatar_url 为签名 URL）
  status                   text         NOT NULL DEFAULT 'active', -- active | disabled（管理员禁用）
  agreement_version        varchar(32),                     -- 已同意协议版本（如 v1-2026-10-23）
  agreed_at                timestamptz,                     -- 协议同意时间
  created_at               timestamptz  NOT NULL DEFAULT now(),
  last_login_at            timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_openid_idx   ON users (openid);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_idx ON users (username);
CREATE INDEX        IF NOT EXISTS users_unionid_idx  ON users (unionid);

-- ---------- 登录会话表（cookie 存明文 token，库中存 sha256 摘要） ----------
CREATE TABLE IF NOT EXISTS auth_sessions (
  id         serial PRIMARY KEY,
  token_hash varchar(64)  NOT NULL,
  user_id    integer      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_agent varchar(256),
  created_at timestamptz  NOT NULL DEFAULT now(),
  expires_at timestamptz  NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS auth_sessions_token_hash_idx ON auth_sessions (token_hash);
CREATE INDEX        IF NOT EXISTS auth_sessions_user_id_idx    ON auth_sessions (user_id);

-- ---------- 游玩点表（坐标统一 GCJ-02） ----------
CREATE TABLE IF NOT EXISTS pois (
  id           serial PRIMARY KEY,
  poi_id       varchar(64),                      -- 推荐源侧 ID，用于幂等 upsert
  name         varchar(128) NOT NULL,
  address      varchar(256),
  city         varchar(64)  NOT NULL,
  category     varchar(64),                      -- 推荐源原始分类
  category_tab varchar(32)  NOT NULL DEFAULT '自然风光',  -- 用户端分类 tab
  description  text,
  lat          numeric(10,6),
  lng          numeric(10,6),
  image        text,
  price        numeric(10,2),
  price_text   varchar(64),
  jump_url     text,
  poi_level    integer,
  free         boolean,
  rank         varchar(128),
  ticket_name  varchar(256),
  source       varchar(32)  NOT NULL DEFAULT 'flyai',
  created_at   timestamptz  NOT NULL DEFAULT now(),
  updated_at   timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS pois_poi_id_idx      ON pois (poi_id);
CREATE UNIQUE INDEX IF NOT EXISTS pois_name_city_idx   ON pois (name, city);
CREATE INDEX        IF NOT EXISTS pois_city_idx        ON pois (city);
CREATE INDEX        IF NOT EXISTS pois_category_tab_idx ON pois (category_tab);

-- ---------- 游玩攻略表（source: ai | custom；score 初始 0） ----------
CREATE TABLE IF NOT EXISTS guides (
  id          serial PRIMARY KEY,
  poi_id      integer     NOT NULL REFERENCES pois(id)  ON DELETE CASCADE,
  user_id     integer     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       varchar(128) NOT NULL,
  content     text        NOT NULL,                      -- markdown
  source      varchar(16) NOT NULL DEFAULT 'ai',
  score       integer     NOT NULL DEFAULT 0,            -- 好评+10/中评0/差评-10 累计
  travel_date date,
  days        integer     NOT NULL DEFAULT 1,
  budget      integer,
  is_public       boolean NOT NULL DEFAULT true,         -- 公开到攻略广场（false 仅作者可见）
  like_count      integer NOT NULL DEFAULT 0,            -- 点赞冗余计数（点赞表联动）
  comment_count   integer NOT NULL DEFAULT 0,            -- 评论冗余计数（写入/删除联动）
  status          text    NOT NULL DEFAULT 'active',     -- active | removed（管理员下架）
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guides_poi_id_idx  ON guides (poi_id);
CREATE INDEX IF NOT EXISTS guides_user_id_idx ON guides (user_id);

-- ---------- 旅行计划表（含集合点/集合时间，GCJ-02） ----------
CREATE TABLE IF NOT EXISTS trips (
  id                serial PRIMARY KEY,
  poi_id            integer     NOT NULL REFERENCES pois(id)   ON DELETE CASCADE,
  guide_id          integer     REFERENCES guides(id)          ON DELETE SET NULL,
  creator_id        integer     REFERENCES users(id)           ON DELETE SET NULL,
  creator_name      varchar(64)  NOT NULL,                     -- 快照
  creator_contact   varchar(128) NOT NULL,                     -- 快照
  title             varchar(128),
  depart_date       date         NOT NULL,
  max_people        integer      NOT NULL DEFAULT 6,
  note              text,
  status            varchar(16)  NOT NULL DEFAULT 'open',      -- open | closed
  gather_place_name varchar(120),                              -- 集合点名称（高德选点快照）
  gather_lat        numeric(10,6),                             -- 集合点坐标（GCJ-02）
  gather_lng        numeric(10,6),
  gather_at         timestamptz,                               -- 集合时间
  budget            integer,                                   -- 预算（整数元/人，发起时选填）
  actual_cost       integer,                                   -- 实际花费（整数元，工具箱记录）
  reminder_sent     boolean      NOT NULL DEFAULT false,       -- 出发前 1 天提醒是否已发（幂等）
  created_at        timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS trips_poi_date_creator_idx ON trips (poi_id, depart_date, creator_id);
CREATE INDEX        IF NOT EXISTS trips_poi_id_idx           ON trips (poi_id);
CREATE INDEX        IF NOT EXISTS trips_depart_date_idx      ON trips (depart_date);

-- ---------- 旅行参与者表（发起人自动占 1 席；trip+user 唯一幂等） ----------
CREATE TABLE IF NOT EXISTS trip_participants (
  id           serial PRIMARY KEY,
  trip_id      integer      NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id      integer      REFERENCES users(id)          ON DELETE SET NULL,
  name         varchar(64)  NOT NULL,                      -- 快照
  contact      varchar(128) NOT NULL,                      -- 快照
  avatar_url   text,
  last_read_at timestamptz,                                -- 群聊最近已读时间（未读数依据）
  depart_place_name varchar(120),                          -- 公平会合点助手：成员出发点（GCJ-02，选填）
  depart_lat   numeric(10,6),
  depart_lng   numeric(10,6),
  created_at   timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS trip_participants_trip_user_idx ON trip_participants (trip_id, user_id);
CREATE INDEX        IF NOT EXISTS trip_participants_user_id_idx   ON trip_participants (user_id);
CREATE INDEX        IF NOT EXISTS trip_participants_trip_id_idx   ON trip_participants (trip_id);

-- ---------- 旅行群聊消息表（旅行即群聊，参与者即成员；仅参与者可读可发） ----------
CREATE TABLE IF NOT EXISTS chat_messages (
  id         serial PRIMARY KEY,
  trip_id    integer     NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id    integer     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content    varchar(500) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_messages_trip_id_idx    ON chat_messages (trip_id);
CREATE INDEX IF NOT EXISTS chat_messages_trip_id_id_idx ON chat_messages (trip_id, id);
CREATE INDEX IF NOT EXISTS chat_messages_user_id_idx    ON chat_messages (user_id);

-- ---------- 收藏表（user+poi 唯一幂等） ----------
CREATE TABLE IF NOT EXISTS favorites (
  id         serial PRIMARY KEY,
  user_id    integer     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  poi_id     integer     NOT NULL REFERENCES pois(id)  ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS favorites_user_poi_idx ON favorites (user_id, poi_id);
CREATE INDEX        IF NOT EXISTS favorites_user_id_idx  ON favorites (user_id);
CREATE INDEX        IF NOT EXISTS favorites_poi_id_idx   ON favorites (poi_id);

-- ---------- 旅行留言表（仅参与者可读写） ----------
CREATE TABLE IF NOT EXISTS trip_comments (
  id         serial PRIMARY KEY,
  trip_id    integer     NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id    integer     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content    text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trip_comments_trip_id_idx ON trip_comments (trip_id);
CREATE INDEX IF NOT EXISTS trip_comments_user_id_idx ON trip_comments (user_id);

-- ---------- 攻略评价表（可改评；差值结算 guides.score 与 users.points 等额联动） ----------
CREATE TABLE IF NOT EXISTS guide_reviews (
  id          serial PRIMARY KEY,
  guide_id    integer     NOT NULL REFERENCES guides(id) ON DELETE CASCADE,
  trip_id     integer     NOT NULL REFERENCES trips(id)  ON DELETE CASCADE,
  reviewer_id integer     NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  rating      varchar(16) NOT NULL,                        -- good | neutral | bad
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS guide_reviews_guide_trip_reviewer_idx
  ON guide_reviews (guide_id, trip_id, reviewer_id);
CREATE INDEX IF NOT EXISTS guide_reviews_trip_id_idx     ON guide_reviews (trip_id);
CREATE INDEX IF NOT EXISTS guide_reviews_reviewer_id_idx ON guide_reviews (reviewer_id);

-- ---------- 短信验证码表（短信登录入口隐藏，代码与表保留） ----------
CREATE TABLE IF NOT EXISTS sms_codes (
  id          serial PRIMARY KEY,
  phone       varchar(20) NOT NULL,
  code        varchar(10) NOT NULL,
  mock        boolean     NOT NULL DEFAULT false,
  attempts    integer     NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  consumed_at timestamptz
);
CREATE INDEX IF NOT EXISTS sms_codes_phone_created_idx ON sms_codes (phone, created_at);

-- ---------- 系统配置表（后台持久化：高德/推荐源/支付宝/短信等 Key） ----------
CREATE TABLE IF NOT EXISTS app_settings (
  key         varchar(64) PRIMARY KEY,
  value       text,
  description varchar(256),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- 管理后台会话表 ----------
-- ---------- 站内通知表（含管理员广播 type=admin） ----------
CREATE TABLE IF NOT EXISTS notifications (
  id         serial PRIMARY KEY,
  user_id    integer      NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- 接收者
  type       varchar(32)  NOT NULL,   -- trip_join | trip_dissolved | guide_review | guide_comment | admin
  title      varchar(128) NOT NULL,
  body       varchar(256),
  link       varchar(128),            -- 前端跳转参数（如 ?poi=1&trip=2 或 ?guide=3）
  actor_name varchar(64),             -- 触发者昵称快照
  read_at    timestamptz,             -- 未读数 = read_at IS NULL
  created_at timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_id_idx      ON notifications (user_id);
CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON notifications (user_id, created_at);

-- ---------- 攻略点赞表（唯一约束防重，like_count 联动） ----------
CREATE TABLE IF NOT EXISTS guide_likes (
  id         serial PRIMARY KEY,
  guide_id   integer     NOT NULL REFERENCES guides(id) ON DELETE CASCADE,
  user_id    integer     NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS guide_likes_guide_user_idx ON guide_likes (guide_id, user_id);
CREATE INDEX        IF NOT EXISTS guide_likes_user_id_idx    ON guide_likes (user_id);

-- ---------- 攻略评论表（parent_id 自引用顶层评论，两层结构；comment_count 联动） ----------
CREATE TABLE IF NOT EXISTS guide_comments (
  id         serial PRIMARY KEY,
  guide_id   integer      NOT NULL REFERENCES guides(id) ON DELETE CASCADE,
  user_id    integer      NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  parent_id  integer,                 -- 指向同攻略顶层评论 id；顶层为 NULL
  content    varchar(500) NOT NULL,
  created_at timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guide_comments_guide_id_idx ON guide_comments (guide_id);
CREATE INDEX IF NOT EXISTS guide_comments_user_id_idx  ON guide_comments (user_id);

-- ---------- 攻略历史版本表（AI 修改/手动编辑/回退前自动快照，append-only） ----------
CREATE TABLE IF NOT EXISTS guide_versions (
  id         serial PRIMARY KEY,
  guide_id   integer      NOT NULL REFERENCES guides(id) ON DELETE CASCADE,
  title      varchar(128) NOT NULL,
  content    text         NOT NULL,
  note       varchar(200) NOT NULL DEFAULT '',
  created_at timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guide_versions_guide_id_idx ON guide_versions (guide_id);

-- ===================== 旅行工具箱（AA 分摊 / 物品清单） =====================

-- ---------- AA 费用表（整数元；all=全员均摊 / custom=指定成员均摊） ----------
CREATE TABLE IF NOT EXISTS trip_expenses (
  id          serial PRIMARY KEY,
  trip_id     integer     NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title       varchar(64) NOT NULL,
  amount      integer     NOT NULL CHECK (amount > 0),
  payer_id    integer     NOT NULL REFERENCES users(id),  -- 实际付款人
  payer_name  varchar(64) NOT NULL,                       -- 付款人快照名
  split_type  varchar(8)  NOT NULL DEFAULT 'all',         -- all | custom
  creator_id  integer     REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trip_expenses_trip_id_idx ON trip_expenses (trip_id);

-- ---------- AA 费用分摊成员表（仅 split_type=custom 时写入；all 按当前参与者动态算） ----------
CREATE TABLE IF NOT EXISTS trip_expense_members (
  expense_id integer NOT NULL REFERENCES trip_expenses(id) ON DELETE CASCADE,
  user_id    integer NOT NULL REFERENCES users(id),
  PRIMARY KEY (expense_id, user_id)
);
CREATE INDEX IF NOT EXISTS trip_expense_members_user_id_idx ON trip_expense_members (user_id);

-- ---------- 旅行物品清单（共享勾选状态；首次进入工具箱自动初始化常用模板） ----------
CREATE TABLE IF NOT EXISTS trip_checklist_items (
  id         serial PRIMARY KEY,
  trip_id    integer     NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  name       varchar(64) NOT NULL,
  category   varchar(32) NOT NULL DEFAULT '其他',
  checked    boolean     NOT NULL DEFAULT false,
  source     varchar(8)  NOT NULL DEFAULT 'custom',      -- template | custom
  creator_id integer     REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trip_checklist_items_trip_id_idx ON trip_checklist_items (trip_id);
-- 同一旅行下同名物品唯一：配合 upsert(ignoreDuplicates) 防止并发初始化产生重复项
CREATE UNIQUE INDEX IF NOT EXISTS trip_checklist_items_trip_name_idx ON trip_checklist_items (trip_id, name);

-- ---------- 旅行回忆录（行程结束后 AI 生成、可保存；每个旅行保留最近保存的一份） ----------
CREATE TABLE IF NOT EXISTS trip_memories (
  id         serial PRIMARY KEY,
  trip_id    integer      NOT NULL UNIQUE REFERENCES trips(id) ON DELETE CASCADE,
  title      varchar(200) NOT NULL,
  markdown   text         NOT NULL,
  stats      jsonb,
  saved_by   integer      REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id         serial PRIMARY KEY,
  token_hash varchar(64) NOT NULL,
  username   varchar(64) NOT NULL,
  user_agent varchar(256),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_sessions_token_hash_idx ON admin_sessions (token_hash);
CREATE INDEX        IF NOT EXISTS admin_sessions_expires_at_idx ON admin_sessions (expires_at);

-- ---------- 初始配置（幂等；密码哈希请通过后台「系统配置 → 修改密码」设置，勿手写） ----------
INSERT INTO app_settings (key, value, description)
VALUES ('admin_username', 'admin', '管理后台登录账号')
ON CONFLICT (key) DO NOTHING;

-- ---------- 原子计数函数（解决点赞/评论/评分/积分的「读改写」竞态） ----------
-- 说明：PostgREST 环境下通过 supabase-js 的 client.rpc(name, args) 调用。

-- 攻略点赞数原子增减（下限 0）
CREATE OR REPLACE FUNCTION fn_adjust_guide_like_count(p_guide_id bigint, p_delta integer)
RETURNS integer LANGUAGE plpgsql AS $fn$
DECLARE v integer;
BEGIN
  UPDATE guides SET like_count = greatest(0, coalesce(like_count, 0) + p_delta)
   WHERE id = p_guide_id RETURNING like_count INTO v;
  RETURN coalesce(v, 0);
END
$fn$;

-- 攻略评论数原子增减（下限 0）
CREATE OR REPLACE FUNCTION fn_adjust_guide_comment_count(p_guide_id bigint, p_delta integer)
RETURNS integer LANGUAGE plpgsql AS $fn$
DECLARE v integer;
BEGIN
  UPDATE guides SET comment_count = greatest(0, coalesce(comment_count, 0) + p_delta)
   WHERE id = p_guide_id RETURNING comment_count INTO v;
  RETURN coalesce(v, 0);
END
$fn$;

-- 攻略评分原子增减（不设下限：差评累计可为负）
CREATE OR REPLACE FUNCTION fn_adjust_guide_score(p_guide_id bigint, p_delta integer)
RETURNS integer LANGUAGE plpgsql AS $fn$
DECLARE v integer;
BEGIN
  UPDATE guides SET score = coalesce(score, 0) + p_delta
   WHERE id = p_guide_id RETURNING score INTO v;
  RETURN coalesce(v, 0);
END
$fn$;

-- 用户积分原子增减 + 30 天禁发起规则（行锁保证并发安全）
CREATE OR REPLACE FUNCTION fn_adjust_user_points(p_user_id bigint, p_delta integer)
RETURNS TABLE (points integer, create_trip_banned_until timestamptz)
LANGUAGE plpgsql AS $fn$
DECLARE
  v_current integer;
  v_ban timestamptz;
  v_next integer;
  v_active boolean;
BEGIN
  SELECT u.points, u.create_trip_banned_until INTO v_current, v_ban
    FROM users u WHERE u.id = p_user_id FOR UPDATE;

  IF NOT FOUND THEN
    points := 0;
    create_trip_banned_until := null;
    RETURN NEXT;
    RETURN;
  END IF;

  v_current := coalesce(v_current, 0);
  v_active := v_ban IS NOT NULL AND v_ban > now();
  v_next := v_current + p_delta;

  IF v_next < 0 AND NOT v_active THEN
    v_ban := now() + interval '30 days';
  END IF;

  UPDATE users SET points = v_next, create_trip_banned_until = v_ban WHERE id = p_user_id;

  points := v_next;
  create_trip_banned_until := v_ban;
  RETURN NEXT;
END
$fn$;

COMMIT;

-- 完成后建议执行（Supabase/PostgREST 环境）：
-- select pg_notify('pgrst','reload schema');
