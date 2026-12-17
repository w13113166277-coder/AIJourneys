# AI旅行 · 智能推荐与约伴出行

「AI旅行」是一款移动端优先的智能旅行 H5：基于定位/搜索确认位置后，智能推荐周边游玩点（自动入库），一键生成 AI 游玩攻略或按模板手写自定义攻略，保存攻略、发起或加入同行旅行，并通过「攻略评分 + 用户积分等级」体系沉淀优质组织者。

- **预览地址**：https://aijourneys.nat100.top
- **管理后台**：https://aijourneys.nat100.top/admin

## 核心闭环

```
浏览器定位（WGS84→GCJ-02）/ 页头搜索（高德 POI 代理）
  → 确认位置与城市
  → GET /api/pois 按「城市 + 分类 tab」检查 DB 新鲜度（同城同 tab ≥3 条且 7 天内更新则直接读库）
  → 过期则服务端调智能推荐源 search_poi → 规范化（分类映射、坐标转 GCJ-02）→ upsert 入库
  → 返回带距离的推荐列表（用户端只展示库内游玩点）
  → **列表首位常驻「自定义旅行地」入口**：高德搜索/地图点选/纯手输（无坐标地理编码补全）→ POST /api/pois/custom（source=custom 隔离推荐流，幂等）→ 直接拉起发起旅行表单
  → 游玩点详情 → AI 攻略 / 自定义攻略 → 保存攻略（需登录）
  → 基于游玩点（可关联攻略）发起旅行（须登录 + 勾选协议 + 安全提醒确认 + 集合点/集合时间必填；实名认证（阿里云市场身份证二要素））→ **成功弹窗：行程摘要 + 邀请链接（复制 / 系统分享）+ 进入群聊；链接落地自动打开详情并高亮该旅行**
  → 其他用户参加（同样须安全提醒确认，幂等）→ 参与者留言板 + 旅行群聊
  → 行程结束后参与者评价发起人攻略（好评+10/中评0/差评-10，等额联动发起人积分）→ 等级 / 禁发起惩罚
  → 攻略社区：公开攻略广场（评分/点赞/最新排序）+ 点赞 + 评论/回复
  → 站内通知：加入/解散/评价/评论实时触达（消息 Tab「通知」子页签）
```

## 本轮新增（演示模式 / 注册简化 / 使用指南 / 参赛文档）

- **演示模式（一键体验）**：登录页置顶「⚡ 一键体验（演示模式）」按钮，免注册登录预置演示账号（openid `dev:demo:main`，昵称「演示用户」带徽章）；自动幂等种子 30 条攻略 + 20 个旅行 + 群聊/点赞/评论/评价/收藏/通知等 285 条演示数据，10 个演示用户；进程内互斥 + 唯一索引容错防并发重复种子；个人中心昵称旁「演示账号」徽章；管理后台「系统配置 → 演示模式」可一键重置演示数据
- **注册简化**：注册/登录只需手机号验证码（或支付宝一键登录）；协议双勾选合并为单勾选「我已阅读并同意《用户协议》和《免责声明》」（两份文档弹窗保留）
- **使用指南**：项目内图文指南弹层（`src/components/help/help-sheet.tsx`，六章节：快速开始/浏览与发起/加入与沟通/攻略玩法/常用功能/常见问题，目录锚点滚动，未登录可看）；入口 = 首页顶栏（未登录问号按钮 / 登录态头像菜单「❓ 使用指南」）+ 我的 Tab「使用指南」卡片；配套文档 [用户使用指南.md](./用户使用指南.md)
- **参赛说明文档**：[飞猪AI旅行创新大赛参赛说明.md](./飞猪AI旅行创新大赛参赛说明.md)（九字段模板 + `Docs/screenshots/` 7 张真实页面截图）

## 本轮新增（个人中心 / 旅行分享 / 消息通知 / 攻略社区）

- **个人中心完善**：头像上传（前端压缩 256² → 对象存储，30 天签名 URL 随会话续期刷新）；资料编辑（昵称/个性签名/性别/地区）；收藏集中管理（💗 即取消）；我的攻略（评分/点赞/评论数展示，可编辑含公开开关、可删除）；我的行程状态徽章；退出登录醒目常驻
- **旅行分享与传播**：旅行详情/我的行程/发起成功弹窗「分享」生成邀请链接（`?poi=&trip=`），攻略详情「分享」生成 `?guide=` 链接；落地自动打开目标详情（旅行卡片高亮 / 攻略全屏页）；未登录互动先登录、成功后自动续做原动作（pending 登录跳转）；发起成功弹窗「保存海报」——Canvas 生成 750×1100 分享海报 PNG 直接下载
- **消息通知系统**：`notifications` 表 + 四类触发（有人加入我的旅行 / 旅行被解散 / 攻略被评价 / 攻略被评论或回复）；消息 Tab 分「群聊」「通知」双子页签（未读各自统计，Tab 角标为两者之和）；通知列表（类型图标+文案+时间）、未读高亮、点击已读跳转、单条删除、全部已读；30s 全局轮询共享 store
- **攻略社区化**：公开攻略广场（`is_public` 公开/私密，默认公开可选，私密仅作者可见不进广场）；排序「评分最高/点赞最多/最新」；攻略点赞（❤️ toggle，唯一约束防重复，计数并发安全）；攻略评论/回复（两层，评论作者或攻略作者可删，顶层删除级联删回复）；作者可编辑攻略（标题/正文/天数/预算/公开开关）

## 合规与安全

- **协议勾选**：手机号验证码、支付宝登录均须勾选同意《用户协议》和《免责声明》（默认不勾选，后端强校验 `agree_terms`/`agree_disclaimer`/`agreed=1`）；协议全文弹窗可随时查看；users 表记录 `agreement_version` + `agreed_at`（当前版本 `v1-2026-10-23`），个人中心可查看协议与同意记录
- **安全提醒确认**：发起 / 参加旅行提交前弹出安全提醒（防诈骗、人身财产安全、免责声明），须主动确认才能继续，取消则中断；后端校验 `confirmed_safety=true`，未确认 400 `SAFETY_NOT_CONFIRMED`

## 既有能力（移动端体验优化）

- **底部 Tab 导航**：首页 / 攻略（推荐流 + 我的攻略）/ 行程 / 消息（群聊未读汇总）/ 我的；仅 <768px 窄屏显示，安全区避让；行程、消息 Tab 未读角标（99+ 封顶，全局事件同步）；Tab 内容懒挂载常驻，切回首页保留搜索与滚动状态
- **右滑 / 系统返回逐层关闭**：全屏页与底部抽屉接入浏览器历史层（pushState），iOS 侧滑、Android 返回键、浏览器返回逐层关闭；左缘 24px 边缘右滑手势（与地图拖拽/列表滚动防冲突）；抽屉抓手下拉关闭
- **登录态永久保持**：会话 30 天 + `/api/auth/me` 滑动续期（剩余 <7 天自动顺延 30 天），刷新/重启 App 自动恢复，主动登出立即失效，多端独立会话
- **UI/触控统一**：Pressable 按压缩放 + 原生触感、骨架屏/空态/错误态三态组件、下拉刷新、统一动效曲线；新增公开接口 `GET /api/guides/recommended`（推荐攻略流）

## 既有能力（集合点 + 旅行群聊 + App 打包 + 合规）

- **集合点 + 集合时间（必填）**：发起旅行须选择集合点（**打开选择器即按旅行游玩点周边智能推荐地铁站/公交站/景区入口/停车场出入口，地铁多出口自动聚合成站点，横向卡片显示距游玩点距离**；也可关键字搜索或地图点选；保存名称 + GCJ-02 经纬度）与集合时间（默认与出发日期联动 09:00）；旅行详情、加入确认、我的行程、群聊入口均展示；后端缺项 400 `GATHER_REQUIRED` 逐字段提示
- **旅行群聊**：发起旅行自动创建群聊（复用 trips 实体），加入自动进群；按天时间线（5 分钟间隔时间戳）、发送中/失败重试、消息复制/删除（本人可删、发起人可删任意）、成员面板（👑 发起人标识 + 退群/解散入口）、链接与快捷表情渲染、未读角标（`last_read_at` 增量模型）、进入自动已读、滚动到顶加载更早 + 5s 轮询；仅参与者可读可发可删（403 `NOT_PARTICIPANT`），退出旅行自动退群，解散即关闭（群聊 E2E 25 项全通过）
- **Capacitor App 打包**：远程 URL 模式骨架已交付（`android/`、`ios/`、`capacitor.config.ts`），集成 Keyboard/StatusBar/App/Haptics/Clipboard 插件；H5 侧完成键盘遮挡、安全区、100dvh、触控、状态栏等移动端适配；打包步骤见 [Capacitor打包指南.md](./Capacitor打包指南.md)
- **本地部署**：[本地部署与运维.md](./本地部署与运维.md) + `database/init.sql`（全表幂等建库）+ `database/seed.sql`（示例数据）

## 技术栈

| 层 | 技术 |
| --- | --- |
| 框架 | Next.js 16（App Router）/ React 19 / TypeScript 5（strict） |
| UI | shadcn/ui + Tailwind CSS 4；Noto Sans SC（CN 镜像） |
| 地图 | 高德 JS API 2.0（macaron 浅色样式，GCJ-02 坐标系） |
| 数据库 | Supabase（Postgres）+ drizzle-orm（仅 schema 推送）；service-role 客户端绕过 RLS |
| AI 攻略 | 阿里云百炼 DashScope OpenAI 兼容端点（通义千问 qwen-plus，后台可配模型；飞猪优先，失败回退百炼 fliggy_ai_search） |
| 推荐源 | 飞猪 AI 开放平台 MCP（`tools/call`：search_poi / fliggy_fast_search / fliggy_ai_search） |
| 登录 | 手机号验证码（阿里云短信 dysmsapi）注册/登录 + 支付宝一键登录（完整版 SDK 唤起支付宝 App 授权）；已删除用户名密码与微信登录 |
| 实名认证 | 阿里云市场身份证二要素核验 |
| 短信 | 阿里云短信服务 dysmsapi（SendSms，登录/注册/找回密码/修改密码四场景） |
| App 打包 | Capacitor 8（远程 URL 模式；android/ios 工程骨架已生成） |
| 包管理 | 仅 pnpm |

## 架构

```
src/
├── app/
│   ├── page.tsx                     # 服务端入口（generateMetadata 输出微信 og 卡片），渲染 home-app.tsx
│   ├── home-app.tsx                 # 客户端主应用（地图 + 底部抽屉 + Tab 编排）
│   ├── api/                         # 用户端 API（Route Handlers）
│   └── admin/                       # 管理后台（桌面优先）+ /admin/api/*
├── components/                      # map / poi / guide / trip / me / auth / ui
├── hooks/                           # use-geolocation / use-user
├── lib/                             # 前端共享：types / api / geo / level / coord-transform / poi-categories
├── server/                          # 服务端领域层（server-only）
│   ├── flyai-service.ts             # 推荐源 MCP（HMAC 签名 + x-ff-ctx + 缓存）
│   ├── alipay-service.ts            # 支付宝 OAuth（App 授权）
│   ├── password.ts                  # 用户名/密码体系（scrypt 哈希 + 强度校验 + 登录限流）
│   ├── sms-service.ts               # dysmsapi SendSms + 防刷 + mock 降级
│   ├── pois-service.ts / pois-repo.ts
│   ├── guides-service.ts / guides-repo.ts / reviews-repo.ts
│   ├── trips-repo.ts                # 旅行 + 参与者 + 留言 + 实名/禁令校验
│   ├── users-repo.ts / auth.ts      # 用户（用户名/实名/积分/禁令）+ 会话（sha256 token）
│   ├── settings-repo.ts             # app_settings（30s 内存缓存）
│   └── admin-repo.ts / admin-auth.ts
└── storage/database/                # supabase-client + drizzle schema
```

## 文档索引

| 文档 | 说明 |
| --- | --- |
| [功能说明.md](./功能说明.md) | 用户端/后台功能全景与业务规则 |
| [数据库设计.md](./数据库设计.md) | 全部表结构、约束、级联关系 |
| [管理后台使用说明.md](./管理后台使用说明.md) | 登录、各模块、支付宝/短信/高德/推荐源 Key 配置方法 |
| [API文档.md](./API文档.md) | 用户端 + 管理后台全部接口 |
| [测试报告.md](./测试报告.md) | 本轮迭代全系统回归测试记录 |
| [用户使用指南.md](./用户使用指南.md) | 用户端图文使用指南（与项目内指南弹层一致） |
| [飞猪AI旅行创新大赛参赛说明.md](./飞猪AI旅行创新大赛参赛说明.md) | 参赛说明（场景/功能/百炼使用说明/效果截图/复现方式/踩坑） |
| [Capacitor打包指南.md](./Capacitor打包指南.md) | 远程 URL 模式 App 打包（APK/IPA）与移动端适配说明 |
| [本地部署与运维.md](./本地部署与运维.md) | 自托管部署、systemd、备份恢复、排障速查（配合 `database/init.sql` / `seed.sql`） |

## 常用命令

```bash
pnpm run dev          # 开发（热更新）
pnpm run build        # 生产构建
pnpm run start        # 生产启动
pnpm ts-check         # TypeScript 检查
pnpm lint             # ESLint
coze-coding-ai db upgrade   # 推送 drizzle schema 到 Supabase
```

## 关键环境变量

| 变量 | 说明 |
| --- | --- |
| `SIMULATE_LOGIN` | 模拟登录开关（未设置时非生产默认开、生产默认关） |
| `ALIPAY_LOGIN_ENABLED` | 未设置时按是否已配置支付宝凭证自动启用 |
| `REALNAME_REQUIRED` | 默认 true（发起/参加旅行须实名，阿里云市场二要素） |
| `FLYAI_API_KEY` / `FLYAI_SIGN_SECRET` | 推荐源 Key 与签名密钥（app_settings 优先，env 兜底） |
| `ALIPAY_MOCK` | 强制支付宝走 mock 路径（`true`/`false` 显式指定；默认非生产未配置自动 mock） |
| `SMS_MOCK` | 强制短信走模拟验证码路径（`true`） |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | 管理员账号；初始密码由 `ADMIN_PASSWORD` 指定，未设置时首次启动随机生成并仅打印在服务端日志（无默认弱口令） |

> 所有密钥均只存服务端（app_settings 或环境变量），接口只回脱敏预览，严禁下发浏览器。
