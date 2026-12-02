# API 文档

统一约定：
- 错误返回 4xx JSON：`{ error: string, code?: string, fields?: object }`。
- 需要登录的接口通过 cookie `qw_session` 鉴权；后台接口通过 `qw_admin_session`。
- 列表接口分页参数 `page` / `pageSize`（后台）。

## 一、用户端 API

### 0. 页面分享链接（前端落地参数）
- 形态一（旅行）：`/?poi=<游玩点id>&trip=<旅行id>`（发起成功弹窗/行程卡「分享」生成的邀请链接）
- 形态二（攻略）：`/?guide=<攻略id>`（攻略详情页「分享」生成的链接）
- 行为：页面解析后自动打开目标（游玩点详情抽屉并高亮旅行卡片 4 秒 / 攻略全屏详情页）；参数消费后用 `history.replaceState` 清理；未登录用户可浏览详情，需要登录的互动（参加旅行/点赞/评论）先弹登录、成功后自动续做原动作（pending 登录跳转）；poi/guide 缺失或非法时忽略。



### 1.1 登录与会话

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/auth/config` | 登录方式配置：`{ login_mode, simulate_login, password_login, alipay_login_enabled, alipay:{configured,mock}, realname_required, sms_login, sms:{configured,mock} }`——`login_mode` 为 `sms`（手机号短信验证码）或 `simulate`（`SIMULATE_LOGIN` 开启时叠加模拟登录快捷入口）；`password_login:false`（用户名密码登录已移除，恒 false）；`alipay_login_enabled` 支付宝一键登录入口（凭据齐全自动启用）；`realname_required` 由 env `REALNAME_REQUIRED` 决定（默认 false，当前部署设为 true → 发起/参加旅行强制实名）；`sms_login:true`（短信验证码登录为默认方式）；微信登录字段已移除 |
| POST | `/api/auth/demo-login` | **一键体验（演示模式）**：免注册登录预置演示账号（openid `dev:demo:main`），首次自动幂等创建 **10 个演示用户**（1 演示账号 + 9 个模拟用户，不含攻略/旅行等业务数据；进程内互斥 + openid 唯一索引容错防并发重复）→ `{ user:{ id, nickname, avatar_url, phone, is_demo:true } }`；403 `ACCOUNT_DISABLED` 演示账号被禁用 |
| GET | `/api/auth/alipay/authorize` | 跳转支付宝授权页（state cookie 防 CSRF）；**须带 `?agreed=1`**（登录面板勾选协议后放行），否则 400 `TERMS_NOT_AGREED`；未配置时 503 `ALIPAY_NOT_CONFIGURED`（前端按钮禁用） |
| GET | `/api/auth/alipay/callback` | 支付宝授权回调：校验 state → auth_code 换 token → 拉取用户信息 → 自动创建/关联用户（openid `alipay:<user_id>`）→ 重定向 `/?login=alipay` |
| POST | `/api/auth/sms/send` | 发送短信验证码（默认登录方式，阿里云 dysmsapi `SendSms`）。body `{ phone }` → `{ sent, mock, retry_after, dev_code? }`；429 `SMS_TOO_FREQUENT` / `SMS_DAILY_LIMIT`；400 `INVALID_PHONE` |
| POST | `/api/auth/sms/verify` | 校验验证码并登录（首次自动注册，默认登录方式）。body `{ phone, code }` → `{ user }`；400 `CODE_NOT_FOUND`/`CODE_EXPIRED`/`CODE_MISMATCH`/`TOO_MANY_ATTEMPTS` |
| POST | `/api/auth/dev-login` | 模拟登录（SIMULATE_LOGIN 开启时）。body `{ dev_key(8-64位[a-zA-Z0-9:_-]), nickname }` |
| GET | `/api/auth/me` | 当前用户（含 username/real_name_verified/real_name_masked/real_name_verified_at/points/level/create_trip_banned_until/**agreement_version**/**agreed_at**/**bio**/**gender**/**region**/**is_demo**（演示账号标识），到期禁令自动恢复）；未登录 `{ user: null }`。**滑动续期**：会话剩余不足 7 天时自动顺延 30 天并通过 `Set-Cookie` 回写（已上传头像的用户同时刷新 30 天签名 URL） |
| POST | `/api/auth/logout` | 退出登录 |
| POST | `/api/me/avatar` | **上传头像**（需登录，`multipart/form-data` 字段 `file`）。限 JPG/PNG/WebP/GIF、≤5MB（前端已压缩至 256×256 JPEG）；上传至对象存储 `avatars/<uid>_<uuid>.<ext>`，users 存 `avatar_key` + 30 天签名 URL → `{ user, avatar_url }`；400 `INVALID_FILE_TYPE`/`FILE_TOO_LARGE`/`NO_FILE` |
| PATCH | `/api/me/profile` | **修改个人资料**（需登录）。body `{ nickname?(1-24), bio?(≤140，空串清空), gender?("male"\|"female"\|"secret"\|""), region?(≤32) }` → `{ user }`；400 `INVALID_NICKNAME`/`BIO_TOO_LONG`/`INVALID_GENDER`/`REGION_TOO_LONG`/`EMPTY_PATCH` |

### 1.2 实名认证（阿里云市场身份证二要素核验；`REALNAME_REQUIRED=true` 默认开启）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/realname/start` | 发起实名认证（需登录）。body `{ real_name, cert_no }`（18 位身份证格式校验）；阿里云市场二要素核验 → `{ mode:"api", verified:true }`；未配置 503 `REALNAME_NOT_CONFIGURED`；不一致 400 `ID_NAME_MISMATCH` |

### 1.2 游玩点

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/pois?lat&lng&city&tab` | 附近游玩点（tab 为中文分类：全部/自然风光/…）；城市解析链：city 参数 → 高德逆地理 → 库内最近 POI 城市；闭环自动拉取入库 |
| GET | `/api/pois/:id?lat&lng` | 详情 + trips（日期升序，含 creator_level/guide_score/joined/is_creator/**gather_place_name·gather_lat·gather_lng·gather_at 集合信息**）+ guides（评分降序，最新 10，含 source/score） |
| POST | `/api/pois/:id/favorite` | 收藏（需登录，幂等） |
| DELETE | `/api/pois/:id/favorite` | 取消收藏 |
| POST | `/api/pois/custom` | 创建自定义旅行地（需登录，401 `AUTH_REQUIRED`）。body `{ name(必填1-128), address?(≤256), city?(≤64), lat?(±90), lng?(±180) }`——`lat/lng` 必须同时给或同时不给，仅传一个 400 `BAD_LOCATION`；无坐标时服务端调高德地理编码按「name+address/city」补全，补全失败不阻断。入库 `source='custom'`、`category_tab='custom'`，同名同城幂等返回已有记录；成功返回 `{ poi }`。自定义点不进入 `/api/pois` 推荐流 |
| POST | `/api/pois/decide` | **去哪玩决策助手**（匿名可用）。body `{ poi_ids: number[](2-4 个候选), days?(1-10), budget?(0-100万整数元), preference?(≤200 字) }` → `{ markdown }`；服务端取各候选名称/城市/类型/价格/简介组装对比上下文，百炼通义千问输出「🏆 推荐：XXX」+逐候选点评+决策建议（≤500 字）；有效候选 <2 返回 404；未配置百炼 503 `AI_NOT_CONFIGURED`；远程失败 502。前端推荐列表「🤔 纠结去哪？AI 帮你选」横幅 → decide-sheet 多选候选+条件表单，结果页可直接跳转推荐点详情 |
| POST | `/api/pois/:id/narrate` | **拍照 AI 讲解（行中场景）**（需登录 401）。body `{ image: dataUrl(jpeg/png/webp ≤2.8M) }` → `{ markdown }`；百炼 **qwen3-vl-plus** 识别照片主体并结合该游玩点名称/城市/简介撰写讲解，结构「你拍到了什么 / 史实典故 / 传说轶事 / 观赏贴士」，**严格区分史实与传说**（不确定标「待考证」、传说标民间说法、不编造年代人物）；游玩点不存在 404；未配置百炼 503；远程失败/无效输出 502。前端游玩点详情底部 CTA「📷 讲解」→ photo-narrate-sheet 选图/拍照 → 压缩 → 讲解 → 再拍一张 |
| POST | `/api/pois/:id/narrate/ask` | **拍照讲解现场追问（行中场景）**（需登录 401）。body `{ question(1-300 字), context?(讲解原文 ≤8000), history?([{role:"user"\|"assistant",content}] ≤6 轮) }` → `{ answer }`；百炼基于讲解上下文+景点背景连续问答，ASK_SYSTEM 严格区分史实/传说、≤300 字、不重复整段讲解、不编造；游玩点不存在 404；未配置百炼 503；远程失败/无效输出 502。前端 photo-narrate-sheet 讲解结果下「💬 现场追问」对话线程 + 快捷问题 chips |
| GET | `/api/search/poi?keywords&city` | 高德 POI 搜索定位代理（未配置返回 `configured:false`） |
| GET | `/api/search/gather-around?lat&lng&radius?` | **集合点周边推荐**（发起旅行选集合点）：lat/lng 为 GCJ-02（前端以旅行游玩点坐标传入），radius 默认 1500、范围 200~5000，仅接受中国大陆经纬度范围。服务端顺序调用高德周边搜索并按配额聚合：地铁站（2km，多出口按站聚合）/公交站/景区入口游客中心广场/停车场出入口，按距离升序最多 10 条。返回 `{ configured, results: [{ name, address, city, district, lat, lng, distance_m }] }`；未配置 Key `configured:false`，坐标非法 400 |
| GET | `/api/map/config` | 高德 JS Key 下发（**首页地图已下线，前端当前不再调用**，接口保留） |
| GET | `/api/pois/overview?city&tab?&lat?&lng?` | **地图总览**（公开）：只读 DB，不触发推荐源拉取；返回该城市全部坐标非空游玩点（上限 300），含自定义点（`source=custom`），附 `distance/distance_km`（提供 lat/lng 时）。**首页地图已下线，前端当前不再调用**（接口保留）。返回 `{ pois, count }` |

### 1.3 攻略

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/guides/generate` | AI 生成攻略（匿名可用）。body `{ poi_id, travel_date, days, budget?, tags? }` → `{ title, markdown }`；`tags` 为出行场景 key 数组（≤3 个：`kids`带娃/`elder`带老人/`photo`出片/`food`美食/`chill`慢游/`rush`特种兵，见 `src/lib/guide-tags.ts`），每个场景注入**量化硬约束**（每天点数上限/步行上限/午休/黄金机位/餐次等，模型必须遵守）拼入提示词；飞猪优先/百炼回退，均未配置返回「暂未开放」，远程失败 502 |
| POST | `/api/guides/generate-stream` | **AI 攻略流式生成（SSE）**（匿名可用）。body 同 generate（含 `tags?`）；响应 `text/event-stream`，事件 `delta {text}`（逐字增量）/ `done {title, markdown, poi_id, travel_date, days, budget}`（完整结果）/ `error {message}`；百炼流式优先，未配置百炼时飞猪整段作为单个 delta；客户端断开即中止上游生成。前端 guide-sheet 生成中实时渲染 Markdown，可「停止」中止后调整参数重试 |
| POST | `/api/guides/revise` | **攻略对话式修改**（匿名可用）。body `{ markdown(10-30000 字), instruction(1-300 字自然语言指令) }` → `{ title, markdown }`；百炼按指令局部调整原文（只改相关部分、保留其余内容），输出完整新 markdown（以 `#` 标题开头），服务端剥代码块围栏并重提取标题；未配置百炼 503，远程失败 502。前端攻略生成结果页「想让 AI 怎么改？」输入条 |
| POST | `/api/guides/:id/checkup` | **AI 攻略体检**（需登录 401 `AUTH_REQUIRED`；攻略须对当前用户可见，否则 404）。无 body → `{ score(0-100), summary(≤40字), issues:[{level:"high"\|"medium"\|"low", text}], suggestions:string[] }`；百炼质检攻略完整性/合理性/风险（问题 ≤5 条、建议 ≤4 条，服务端净化截断）；未配置百炼 503 `AI_NOT_CONFIGURED`，远程失败 502。前端攻略详情页「🩺 AI 攻略体检」渐变按钮 + 健康分圆环/问题分级/改进建议面板，可重新体检 |
| POST | `/api/guides/from-image` | **截图变行程（多模态）**（需登录 401）。body `{ image: dataUrl(jpeg/png/webp，base64 ≤2.8M 字符), poi_name?(≤128 字) }` → `{ template: { title, days(1-10), dailyPlan, transport, accommodation, tips, reason } }`；百炼 **qwen3-vl-plus** 视觉模型（`BAILIAN_VL_MODEL` 可覆盖）识别行程截图，严格 JSON 输出、只提取图中真实信息；非行程图 400 `NOT_TRIP_IMAGE`；解析失败/远程失败 502；未配置百炼 503。前端 guide-sheet「📷 截图变行程」页签：选图 → Canvas 压缩（≤1600px JPEG ≤2MB）→ 识别 → 预填「自己写」表单供核对保存 |
| POST | `/api/guides/generate-plans` | **三方案对比生成**（匿名可用）。body 同 generate（`poi_id, travel_date, days, budget?, tags?`）→ `{ recommended:"save"\|"comfort"\|"luxury", reason, comparison, plans:[{key,label,emoji,title,markdown}] }`；百炼一次产出 省钱/舒适/享受 三档完整攻略+推荐档+理由+对比表（结构化标记解析 `parsePlansResult`）；未配置百炼 503，远程失败/解析失败 502。前端 guide-sheet「⚖️ 三方案对比」模式 → guide-plans 推荐横幅+对比表+三档切换+保存选中 |
| POST | `/api/guides/outline` | **大纲先行**（匿名可用）。body 同 generate → `{ outline }`（每日大纲 markdown：Day1/Day2… 主题+景点串）；百炼先出大纲供用户确认，确认后大纲拼入 generate/generate-stream 提示词再展开全文；未配置百炼 503，远程失败 502。前端 guide-sheet「📋 大纲先行」模式：大纲确认页 → 生成全文 |
| POST | `/api/guides/from-inspiration` | **灵感图变主题攻略（审美解构）**（需登录 401）。body `{ image: dataUrl(jpeg/png/webp ≤2.8M), days?(1-10 默认 2), budget?(null 可) }` → `{ vibe:{vibe,mood,elements,season,palette,scene_keywords,suggested_cities}, pois:[PoiCard], title, markdown, days, budget }`；qwen3-vl-plus 解构审美 vibe → `matchPoisForInspiration` 按关键词+城市库内匹配游玩点 → 以 vibe 为主题生成跨点攻略；无匹配点返回 `{pois:[],markdown:null}`；未配置百炼 503，远程失败 502。前端攻略 Tab「灵感图变主题攻略」横幅 → inspiration-sheet |
| POST | `/api/guides/replan` | **行程应急重排（行中场景）**（匿名可用）。body `{ markdown(10-30000 字), disruption(1-300 字突发状况), from_day?(1-30), condition?(≤200 字当前约束) }` → `{ title, markdown, changes_summary }`；百炼按突发状况重排剩余行程（保留已游玩部分、调整后续节奏顺序），输出完整新 markdown + 调整说明；未配置百炼 503，远程失败 502。前端攻略详情作者「🚨 行程应急重排」→ guide-replan-sheet，预览满意可覆盖保存（updateMyGuide） |
| POST | `/api/guides/story-walk` | **城市主题故事漫游（行前）**（匿名可用）。body `{ city(1-64 字), theme?(≤40 字，默认「城市印象」), days?(1-3 默认 1) }` → `{ city, theme, days, pois:[{id,name,city,image,description}], title, markdown }`；`listPoisByCity` 取该城市库内真实游玩点（≤8，排除 custom、poi_level 降序）→ 百炼以一条主题线串起「主题缘起/漫游路线/故事彩蛋/出片与贴士」，史实与传说区分、只用给定真实 POI；无 POI 返回 `{pois:[],markdown:null}`；未配置百炼 503，远程失败 502。前端攻略 Tab「城市故事漫游」横幅 → story-walk-sheet |
| POST | `/api/guides/from-favorites` | **收藏夹一键成行（行前）**（需登录 401）。body `{ poi_ids?([int] ≤20，默认全部收藏), days?(1-10 默认 2), budget?(int null 可), travel_date?(YYYY-MM-DD，默认一周后), tags?(≤3) }` → `{ title, markdown, pois:[StoryWalkPoi], days, budget }`；`listFavoriteIds` 无收藏 400 `NO_FAVORITES`，选中∩收藏取≤12 个 `getPoiRow` → `generateGuideFromPois` 按坐标地理顺路串多日行程（跨城市说明城际交通、天数不足取舍、注入场景硬约束）；未配置百炼 503，远程失败 502。前端我的 Tab「我的收藏」标题「🧳 一键成行」→ favorites-to-trip-sheet |
| POST | `/api/guides/plan-chat` | **AI 旅行管家对话规划（行前）**（需登录 401）。body `{ messages:[{role:"user"\|"assistant", content(1-2000 字)}](1-20 轮) }` → `{ reply, ready, spec:{poi_id,poi_name,city,days,travel_date,budget,tags}\|null }`；BUTLER_SYSTEM 多轮对话每次只问 1-2 关键问题，目的地+天数明确即 ready（ready 时 reply 仅简短确认），严格 JSON 解析；`resolveDestination` 先 `findPoiByName` 库内匹配、否则 `createCustomPoi` 地理编码建点；未配置百炼 503，远程失败 502。前端攻略 Tab「AI 旅行管家」横幅 → plan-chat-sheet 对话气泡，ready 后 spec 卡 → generateGuideStream 流式展开全文 → 保存 |
| POST | `/api/guides` | 保存攻略（需登录）。body：`{ poi_id, title?, source: "ai"\|"custom", content?, template?, travel_date?, days, budget?, is_public?(默认 true) }`。`source=ai` 时 content 必填；`source=custom` 时 template 必填（`{ dailyPlan, transport?, accommodation?, tips?, reason? }`），服务端拼装 markdown；title 缺省自动生成 |
| GET | `/api/guides/:id` | 攻略详情（含 source/score/**is_public/like_count/comment_count/liked**；私密攻略仅作者可见，否则 404 `GUIDE_NOT_FOUND`） |
| GET | `/api/guides/recommended?page&page_size&sort` | **公开攻略广场**（底部 Tab「攻略」）：`sort=score`(默认 评分最高) / `likes`(点赞最多) / `latest`(最新)；仅公开攻略（is_public=true），返回 `{ items: GuideSummary[], total, page, page_size, sort }`，每条含 poi_name/poi_image/poi_city/author/source/score/**like_count/comment_count/liked**（liked 需登录） |
| GET | `/api/me/guides` | 我的攻略（评分降序，含私密），返回 `{ guides: [...] }` |
| PATCH | `/api/me/guides/:id` | **编辑我的攻略**（仅作者，否则 404 `GUIDE_NOT_FOUND`）。body `{ title?(1-128), content?(markdown), travel_date?, days?(1-30), budget?(0-1000000，null 清空), is_public? }` → `{ guide }`；400 `INVALID_TITLE`/`EMPTY_CONTENT`/`INVALID_DAYS`/`INVALID_BUDGET`/`EMPTY_PATCH`；**标题/正文变化时自动追加快照 `guide_versions`（note=手动编辑）** |
| POST | `/api/me/guides/:id/revise` | **AI 修改已保存攻略**（需登录 401；仅作者 404）。body `{ instruction(1-300 字) }` → `{ guide }`；百炼按指令局部调整原文输出完整新 markdown，**修改前自动快照**（note=`AI 修改：…`）后更新攻略；未配置百炼 503，远程失败 502。前端攻略详情作者「AI 修改」弹层 |
| GET | `/api/me/guides/:id/versions` | **修改历史列表**（需登录；仅作者 404）→ `{ items: GuideVersionItem[] }`（id/guide_id/title/content/note/created_at，最近 20 条倒序）。前端攻略详情作者「历史版本」弹层 |
| POST | `/api/me/guides/:id/versions/restore` | **一键回退到历史版本**（需登录；仅作者 404）。body `{ version_id }` → `{ guide }`；**回退前先自动快照当前稿**（note=回退前自动备份）再覆盖标题/正文，故回退可再回退；版本不存在 404 `VERSION_NOT_FOUND` |
| DELETE | `/api/me/guides/:id` | 删除我的攻略（仅作者，403 越权） |
| POST | `/api/guides/:id/like` | **点赞攻略**（需登录，幂等 `already_liked`）→ `{ liked:true, like_count }`；唯一约束防重复，插入成功才 +1 |
| DELETE | `/api/guides/:id/like` | **取消点赞**（需登录，幂等）→ `{ liked:false, like_count }` |
| GET | `/api/guides/:id/comments` | **评论列表**（公开；私密攻略仅作者可见 404）→ `{ items: [{ id, guide_id, parent_id, content, created_at, user:{id,nickname,avatar_url}\|null, reply_to_nickname }], total }` |
| POST | `/api/guides/:id/comments` | **发表评论/回复**（需登录）。body `{ content(1-500), parent_id?(须为顶层评论) }` → `{ item }`；404 `PARENT_NOT_FOUND` 父评论不存在/非顶层 |
| DELETE | `/api/guides/comments/:id` | **删除评论**（需登录；评论作者或攻略作者，否则 403 `FORBIDDEN`；顶层删除级联删回复）→ `{ deleted:true }` |

### 1.3.1 站内通知（消息 Tab「通知」子页签）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/notifications?page&page_size` | **通知列表**（需登录，最新优先）→ `{ items: [{ id, type, title, body, link, actor_name, read_at, created_at }], total, page, page_size }`；type ∈ `trip_join`(有人加入我的旅行) / `trip_dissolved`(旅行被解散) / `guide_review`(攻略被评价) / `guide_comment`(攻略被评论/回复) |
| GET | `/api/notifications/unread-count` | **未读通知数**（需登录）→ `{ count }`（read_at 为 null 的条数；与群聊未读并行统计，消息 Tab 角标为两者之和） |
| POST | `/api/notifications/read` | **标记已读**（需登录）。body `{ id }` 单条 / `{ all:true }` 全部已读 → `{ ok:true }` |
| DELETE | `/api/notifications/:id` | **删除单条通知**（需登录，仅本人，否则 404）→ `{ deleted:true }` |

### 1.4 旅行与评价

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/pois/:id/trips` | 发起旅行（需登录+**安全提醒确认**+**集合点/集合时间**+手机号；**须实名认证**——`REALNAME_REQUIRED=true` 时须实名（阿里云市场二要素））。body `{ depart_date, max_people(2-10), note?, guide_id?, phone?, confirmed_safety, gather_place_name, gather_lat, gather_lng, gather_at }`——`gather_place_name`（1-120 字）、`gather_lat`（±90）/`gather_lng`（±180）GCJ-02、`gather_at`（ISO datetime）四项必填，缺/错 400 `GATHER_REQUIRED`（`fields` 逐字段错误信息）；`confirmed_safety` 须为 `true`；400 `SAFETY_NOT_CONFIRMED` 未确认安全提醒；403 `REALNAME_REQUIRED` 未实名（先于安全/集合/手机号校验）；403 `TRIP_CREATE_BANNED`（含 banned_until）禁发起中；404 `TRIP_NOT_FOUND` 关联攻略无效 |
| POST | `/api/trips/:id/join` | 参加（需登录+**安全提醒确认**，幂等 `already_joined`；首次需 phone；**须实名认证**）。body `{ phone?, confirmed_safety }`；400 `SAFETY_NOT_CONFIRMED` 未确认安全提醒；403 `REALNAME_REQUIRED` 未实名；409 `TRIP_FULL` 满员 |
| GET/POST | `/api/trips/:id/comments` | 留言板（仅参与者，否则 403 `NOT_PARTICIPANT`；content ≤500） |
| GET | `/api/trips/:id/chat/messages?before_id&after_id&limit` | **旅行群聊·拉取消息**（需登录，仅参与者 403 `NOT_PARTICIPANT`）。无参返回最近 `limit`（默认 30，≤100）条（升序）；`before_id` 分页取更早（降序返回）；`after_id` 增量轮询（取该 id 之后新消息，升序）。响应 `{ messages: [{ id, trip_id, user: { id, nickname, avatar_url }, content, created_at, is_ai? }], members: [{ id, name, avatar_url, contact, is_creator, user_id }], unread_count, trip: { id, creator_id, creator_name, depart_date, gather_place_name, gather_lat, gather_lng, gather_at, status } }`（`is_ai=true` 为 AI 旅行助手消息） |
| POST | `/api/trips/:id/chat/messages` | **旅行群聊·发消息**（需登录，仅参与者）。body `{ content }`（1-500 字）→ `{ message }`；发送同时刷新本人 `last_read_at`。content 支持「图文分享卡片」JSON：`{"__card__":"travel-share","kind":"trip"\|"guide","title","desc","image","url","poi_id"?,"trip_id"?,"guide_id"?}`（由前端 `buildTripCardMessage`/`buildGuideCardMessage` 生成），群聊内渲染为缩略图+标题+简介的可点击卡片 |
| DELETE | `/api/trips/:id/chat/messages/:messageId` | **旅行群聊·删除消息**（需登录，仅参与者）。本人可删自己的消息；旅行发起人可删群内任意消息（否则 403 `FORBIDDEN`）；消息不存在 404 `MSG_NOT_FOUND` → `{ ok: true }` |
| POST | `/api/trips/:id/chat/read` | **旅行群聊·标记已读**（需登录，仅参与者）→ `{ ok: true }`；刷新本人 `last_read_at = now()` |
| POST | `/api/trips/:id/chat/ask-ai` | **群聊 AI 旅行助手提问**（需登录，仅参与者 403 `NOT_PARTICIPANT`）。body `{ content }`（1-500 字）→ `{ question, answer }`（均为 ChatMessageItem，answer.is_ai=true、发送者为系统账号「AI旅行助手」）。提问与回复均入库全员可见；上下文=旅行信息+游玩点+关联攻略摘录+最近 20 条群聊，百炼通义千问作答（≤500 字）；未配置百炼 503 `AI_NOT_CONFIGURED`；AI 调用失败时回复致歉消息（不抛错） |
| POST | `/api/trips/:id/chat/summarize` | **群聊 AI 总结**（需登录，仅参与者 403）。无 body → `{ message }`（ChatMessageItem，is_ai=true）；取最近 100 条非卡片、非 AI 消息，百炼生成「📋 群聊小结」（📌 讨论要点 / ✅ 待办事项 / ❓ 未决问题），以 AI 助手身份入库全员可见；无有效消息时回复友好提示；未配置百炼 503 `AI_NOT_CONFIGURED`。前端群聊顶部 ✨ 总结按钮 |
| POST | `/api/trips/:id/review` | **评价关联攻略**（需登录，仅参与者，**行程结束后才可评**）。body `{ rating: "good"\|"neutral"\|"bad" }` → `{ rating, guide_score, creator_points, creator_level, creator_banned_until }`；可改评按差值结算（攻略分与发起人积分等额联动）；400 `SELF_REVIEW`/`GUIDE_NOT_LINKED`/`TRIP_NOT_FINISHED`；403 `NOT_PARTICIPANT`；404 `TRIP_NOT_FOUND` |
| POST | `/api/trips/:id/memory` | **行后旅行回忆录（行后场景）**（需登录，仅参与者 403 `NOT_PARTICIPANT`，**行程结束后才可生成**）。无 body → `{ title, markdown, stats:{poi_name,city,depart_date,participant_count,total_cost,per_person,budget,ratings:{good,neutral,bad},message_count} }`；`generateTripMemory` 聚合旅行信息/参与者/AA 账单结算/旅伴评价计数/群聊原话/关联攻略 → 百炼生成「旅程速写/那些天/账单记忆/群聊金句/旅伴评价/写在最后」600-1200 字图文回忆，**只基于真实数据、群聊金句逐字引用、评价仅计数不编造原话**；400 `TRIP_NOT_FINISHED`（depart_date≥今天）；404 `TRIP_NOT_FOUND`；未配置百炼 503 `AI_NOT_CONFIGURED`，远程失败 502。前端行程 Tab 已结束行程「📜 生成旅行回忆录」→ trip-memory-sheet |
| GET | `/api/trips/:id/memory` | **读取已保存的回忆录**（需登录，仅参与者 403）。返回 `{ memory: { trip_id,title,markdown,stats,saved_by,created_at,updated_at } \| null }`，未保存为 `null`。前端打开面板时先读，有则直接展示 |
| PUT | `/api/trips/:id/memory` | **保存/覆盖回忆录**（需登录，仅参与者；行程结束后 depart_date<今天，否则 400 `TRIP_NOT_FINISHED`）。body `{ title:1-200字, markdown:10-40000字, stats? }` → `{ memory }`；trip_memories 表 `trip_id` 唯一，重复保存即覆盖（`updated_at` 刷新），400 `BAD_TITLE`/`BAD_CONTENT`/`BAD_STATS` |
| GET/POST/DELETE | `/api/trips/:id/tools/expenses` | **AA 账单（仅参与者，否则 403 `NOT_PARTICIPANT`）**。GET → `{ expenses, participants, settlement:{ total, members:[{user_id,name,paid,share,balance}] } }`（整数元；`balance` 正=应收回/负=应补；`all` 按当前全员均摊，不整除余数计入排序首位）。POST body `{ title 1-64, amount 正整数元, payer_id（必须参与者否则 400 PAYER_NOT_PARTICIPANT）, split_type:"all"\|"custom", member_ids?:number[]（custom 必填≥1 人，否则 400 NO_SPLIT_MEMBERS） }` → 费用+完整账单。DELETE `?expense_id=` → `{ success:true, ...账单 }` |
| GET/POST/PATCH/DELETE | `/api/trips/:id/tools/checklist` | **共享物品清单（仅参与者）**。GET 首次进入自动初始化 10 项模板（幂等）→ `{ items:[{id,name,category,checked,source:"template"\|"custom",creator_id}], total, done }`；POST `{ name 1-64, category? }` 添加自定义项；PATCH `{ item_id, checked:boolean }` 全员共享勾选状态；DELETE `?item_id=` 仅自定义项可删（模板项 400） |
| POST | `/api/trips/:id/tools/checklist/ai` | **AI 智能物品清单**（需登录，仅参与者 403）。无 body → `{ items, total, done, added }`；百炼按目的地/出发月份季节/天数/游玩点类型生成 8-14 项专属物品（分类：证件财物/电子设备/衣物/药品/其他），与现有清单按名称去重后批量入库（`source=custom`，上限 16 项/次），`added` 为实际新增数；未配置百炼 503 `AI_NOT_CONFIGURED`。前端工具箱清单页「✨ AI 生成」按钮 |
| GET/PATCH | `/api/trips/:id/tools/budget` | **预算（仅参与者）**。GET → `{ budget, actual_cost }`（整数元，可空）；PATCH body `{ budget?:0-1亿整数\|null, actual_cost?:同 }`（null 清空；非法 400）→ 回显两值 |
| GET | `/api/trips/:id/tools/fairness` | **公平会合点助手（仅参与者 403）**。无 body → `{ gather:{place_name,lat,lng,at}, members:[{user_id,name,avatar_url,departure:{place_name,lat,lng}\|null,duration_min,status:"ok"\|"unset"\|"unreachable"}], summary:{verdict:"fair"\|"ok"\|"unfair"\|"unknown",spread_min,suggestion} }`；按高德公交/地铁路线（含步行接驳，短距离降级步行）估算各成员到集合点耗时，60s 进程缓存；≥2 人算出才给结论（最大差≤15min fair/≤30 ok/>30 unfair+建议）；远程失败该成员标 unreachable 不抛错 |
| PATCH | `/api/trips/:id/departure` | **设置/清除我的出发点（仅参与者 403）**。body `{ place_name, lat, lng }` 或三者全 `null`（清除）→ `{ ok:true }`；name 与 lat/lng 须同空同非空（否则 400）；存 `trip_participants.depart_place_name/depart_lat/depart_lng`（GCJ-02），供 fairness 计算 |
| GET | `/api/cron/trip-reminders` | **出发提醒扫描**：扫描「明天出发 + status=open + reminder_sent=false」的旅行，给全部参与者写 `type=trip_reminder` 通知并置标记（幂等，重复调用 sent=0）→ `{ ok:true, sent }`；配置 `CRON_SECRET` 时需 `?secret=` 或 `x-cron-secret`；`/api/me/trips` 拉取时也会 fire-and-forget 惰性触发 |
| GET | `/api/me/trips` | 我的行程（含 guide_title/guide_score/creator_name/my_rating/trip_status + **gather_place_name/gather_lat/gather_lng/gather_at 集合信息 + unread_count 群聊未读数**）。**可选日期筛选 `from=YYYY-MM-DD&to=YYYY-MM-DD`（按 depart_date 字符串区间，供行程日历按月拉取；格式非法 400 BAD_DATE，单传一个参数也支持）** |
| DELETE | `/api/me/trips/:tripId` | 取消报名；发起人退出=解散（`trip_deleted:true`），级联删参与者/留言/群聊消息/评价 |
| PATCH | `/api/me/trips/:tripId` | **关联攻略到旅行（仅发起人）**。body `{ guide_id }`（正整数）；攻略须与旅行同游玩点且为本人所写，否则 400 `GUIDE_MISMATCH`；非发起人 403 `NOT_CREATOR`；旅行不存在 404 `TRIP_NOT_FOUND`；未登录 401 → `{ linked:true }`。发起成功弹窗自动生成 AI 攻略后调用此接口完成关联 |
| GET | `/api/me/favorites` | 我的收藏 |

### 1.5 推荐源调试代理（界面不引用）
`GET /api/flyai/config`（配置状态脱敏）、`/api/flyai/poi?city&keyword&category`、`/api/flyai/keyword?q`。

## 二、管理后台 API（均需管理员会话）

### 2.1 认证
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/admin/api/auth/config` | 登录方式（dev 免密是否可用） |
| POST | `/admin/api/auth/login` | 账号密码登录 |
| POST | `/admin/api/auth/dev-login` | 开发模式一键登录（仅非生产） |
| POST | `/admin/api/auth/logout` / GET `/admin/api/auth/me` | 登出 / 当前管理员 |

### 2.2 数据
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/admin/api/stats` | 总量统计 |
| GET | `/admin/api/stats/overview` | **扩展概览**：基础计数 + comment_count/like_count/notification_count/**active_user_count（30 天内有会话的去重用户）/disabled_user_count** + **trend.users/trips/guides 近 7 天逐日新增数组 `{date,count}`** |
| GET | `/admin/api/pois?q&tab&page` | 游玩点分页 |
| DELETE | `/admin/api/pois/:id` | 删除游玩点 |
| POST | `/admin/api/pois/refresh` | 按 `{ city, tab }` 手动拉取推荐源入库 |
| GET | `/admin/api/guides?q&page` | 攻略分页（含 source/score/**is_public/status/like_count/comment_count**） |
| PATCH | `/admin/api/guides/:id` | **审核操作**：body `{ status?: "active"\|"removed", is_public?: boolean }`（下架后不进广场/公开列表，作者仍可见） |
| DELETE | `/admin/api/guides/:id` | 删除攻略 |
| GET | `/admin/api/comments?q&page&pageSize` | **评论分页**（含 content/作者 nickname/所属攻略 title，最新优先） |
| DELETE | `/admin/api/comments/:id` | **删除违规评论**（顶层级联删回复，按实际行数重算 comment_count） |
| POST | `/admin/api/notifications/broadcast` | **全局广播**：body `{ title(2-64), body(2-500), link?(≤128) }` → 给全部 status=active 用户写入 type=admin 通知，返回 `{ count }` |
| GET | `/admin/api/trips?scope=upcoming\|past&page` | 旅行分页 |
| GET | `/admin/api/trips/:id/participants` | 参与者列表 |
| DELETE | `/admin/api/trips/participants/:id` | 移除成员 |
| DELETE | `/admin/api/trips/:id` | 删除旅行 |
| GET | `/admin/api/users?q&page&status?` | 用户分页（含 points/status/create_trip_banned_until 与计数；status=active\|disabled 筛选） |
| PATCH | `/admin/api/users/:id` | **禁用/启用**：body `{ status: "active"\|"disabled" }`；禁用时删除该用户全部会话，其登录被 403 ACCOUNT_DISABLED 拦截 |

### 2.3 系统配置
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/admin/api/settings` | 脱敏视图：`amap` / `flyai` / `bailian`（api_key_configured/preview + model） / `alisms` / `alipay`（app_id 与回调地址明文、私钥公钥仅 `*_configured` 布尔、login_ready/real_ready 状态） |
| PUT | `/admin/api/settings` | 更新 Key（body 字段：`js_key/security_code/service_key/flyai_api_key/bailian_api_key/bailian_model/alisms_access_key_id/alisms_access_key_secret/alisms_sign_name/alisms_template_login/alisms_template_register/alisms_template_forgot/alisms_template_change/alipay_app_id/alipay_pid/alipay_aes_key/alipay_private_key/alipay_public_key/alipay_oauth_redirect/realname_appcode/realname_api_url`；空字符串不修改） |
| POST | `/admin/api/settings/sms-test` | 短信连通性测试。body `{ phone }` → `{ ok, detail }`；400 未配置完整或阿里云报错 |
| POST | `/admin/api/settings/bailian-test` | 百炼连通性测试（最小对话请求验证 Key 与模型）→ `{ ok, detail, model?, latency_ms? }` |
| POST | `/admin/api/settings/password` | 修改管理员密码 `{ old_password, new_password }` |
| POST | `/admin/api/demo/reset` | **演示数据一键重置**：清空演示账号（`dev:demo:main`）的旅行/攻略/通知/收藏（trips/guides 子表级联清理）并重新种子 → `{ ok, guides, trips }` |
| GET | `/admin/api/amap/geocode?address` / `/admin/api/amap/poi?keywords&city` | 高德连通性测试 |

## 三、关键错误码速查

| code | HTTP | 含义 |
| --- | --- | --- |
| `AUTH_REQUIRED` | 401 | 需要登录 |
| `REALNAME_REQUIRED` | 403 | 未完成实名认证（发起/加入旅行前置；`REALNAME_REQUIRED=true` 默认开启） |
| `REALNAME_NOT_CONFIGURED` | 503 | 未配置实名核验服务（后台「实名核验」未填 AppCode/调用地址） |
| `ID_NAME_MISMATCH` | 400 | 姓名与身份证号不一致（阿里云市场二要素核验未通过） |
| `TERMS_NOT_AGREED` | 400 | 未勾选同意《用户协议》/《免责声明》（手机号验证码登录 body `agree_terms`+`agree_disclaimer`、支付宝授权 `agreed=1`） |
| `SAFETY_NOT_CONFIRMED` | 400 | 未确认出行安全提醒（发起/参加旅行 body `confirmed_safety=true`） |
| `GATHER_REQUIRED` | 400 | 集合点/集合时间缺失或不合法（发起旅行必填 `gather_place_name/gather_lat/gather_lng/gather_at`，`fields` 逐字段提示） |
| `ALIPAY_NOT_CONFIGURED` | 503 | 支付宝未配置（支付宝一键登录不可用） |
| `INVALID_PHONE` | 400 | 手机号格式错误 |
| `SMS_TOO_FREQUENT` | 429 | 60s 内重复发送 |
| `SMS_DAILY_LIMIT` | 429 | 当日发送上限 |
| `CODE_NOT_FOUND` / `CODE_EXPIRED` / `CODE_MISMATCH` / `TOO_MANY_ATTEMPTS` | 400 | 验证码不存在/过期/错误/超尝试次数 |
| `PHONE_REQUIRED` | 400 | 首次发起/参加需手机号 |
| `TRIP_FULL` | 409 | 旅行满员 |
| `NOT_PARTICIPANT` | 403 | 非旅行参与者 |
| `SELF_REVIEW` | 400 | 不能评价自己的攻略 |
| `GUIDE_NOT_LINKED` | 400 | 旅行未关联攻略 |
| `TRIP_NOT_FINISHED` | 400 | 行程未结束，暂不可评价 |
| `TRIP_CREATE_BANNED` | 403 | 禁发起中（响应含 banned_until） |
| `ACCOUNT_DISABLED` | 403 | 账号已被管理员禁用（登录拦截；在线会话也会立即失效） |
| `BAD_DATE` | 400 | 日期筛选参数格式错误（需 YYYY-MM-DD） |
