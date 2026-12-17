# AI旅行 · AI 攻略 + 约伴出行的一站式旅行平台

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-61dafb?logo=react)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript)](https://www.typescriptlang.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql)](https://www.postgresql.org)
[![Docker Compose](https://img.shields.io/badge/Docker%20Compose-ready-2496ed?logo=docker)](https://docs.docker.com/compose/)
[![Capacitor](https://img.shields.io/badge/Capacitor-Android%20App-119eff)](https://capacitorjs.com)

> 把「**发现 → 规划 → 约伴 → 同行 → 回忆**」串成一个闭环：AI 不只是"给一段攻略文本"，而是真正参与一次旅行的每个环节。

- 🌐 **在线体验**：<https://aijourneys.nat100.top>（移动端优先，桌面端居中手机画布）
- 📱 **Android App**：<https://aijourneys.nat100.top/aitravel.apk>（约 8.9 MB，需卸载旧版本后安装）
- 🛠 **管理后台**：<https://aijourneys.nat100.top/admin>（凭管理员账号密码登录；公网环境已关闭一键免密登录）
- 📖 **参赛 issue 正文**： [`Docs/参赛issue正文.md`](./Docs/参赛issue正文.md) ｜ 参赛说明： [`Docs/飞猪AI旅行创新大赛参赛说明.md`](./Docs/飞猪AI旅行创新大赛参赛说明.md)

## 旅行场景与目标用户

**场景**：行前决策与规划、约伴同行、行中应变、行后沉淀，以及旅行内容社区。

**目标用户**：

- 想去玩但**不知道去哪、玩什么**的人（有假期没方向）
- 有人同行需求、但**凑人靠朋友圈/微信群大海捞针**的人
- 已经成行、但**账单/清单/集合信息散落在群聊里**的小团体
- 喜欢记录与分享旅行的人

| 真实痛点 | 现状 | 本项目怎么解 |
| --- | --- | --- |
| 到了陌生城市不知道周边有什么好玩的 | 现搜现看，信息零散、真假难辨 | 飞猪真实 POI 按「城市 + 分类」推荐，自动入库缓存，7 天新鲜度 |
| 攻略要自己东拼西凑 | 复制粘贴笔记，路线常走回头路 | 一句话 / 一张图 / 几个收藏点，AI 直接出可执行多日行程 |
| 想约伴只能发朋友圈碰运气 | 没有结构化工具，集合点 / 费用说不清 | 约伴广场 + 发起旅行（集合点 / 时间必填）+ 公平会合点助手 |
| 成行后拉个微信群，信息全淹没 | 账单靠手算，清单靠记，集合靠问 | 群聊 + AA 账单结算 / 共享清单 / 预算对比 / 出发提醒 工具箱 |
| 旅途中突发状况（误车 / 闭园 / 下雨） | 整份行程作废重排 | AI 按突发情况重排剩余行程，保留已玩部分 |
| 旅行结束只剩一堆照片 | 回忆散落、难以复盘 | 一键生成图文回忆录（只基于真实数据） |

## 功能地图

### ① 行前：AI 把「想法」变成「可执行行程」

- **AI 攻略生成**（流式）：填日期 / 天数 / 预算，SSE 逐字输出完整攻略，边写边看、可随时停止；支持 **✍️ 单方案 / ⚖️ 三方案对比（省钱 · 舒适 · 享受并排 + AI 推荐）/ 📋 大纲先行（先出骨架确认后再展开）** 三种模式
- **6 种出行场景硬约束**：带娃 / 带老人 / 出片 / 美食 / 慢游 / 特种兵——每种注入**量化约束**（如带娃每天 ≤3 个点 + 午休、带老人单次步行 ≤800 米、特种兵每天 4–6 个点早出晚归），而不是泛泛的"带娃友好"
- **🤖 AI 旅行管家对话规划**：像聊天一样说「想去杭州玩两天、带娃、慢一点」，多轮对话每次只问 1–2 个关键问题，收敛成参数后一键出攻略
- **🧳 收藏夹一键成行**：勾选收藏点，按**地理就近**与游览节奏串成多日行程（减少折返、跨城说明城际交通、天数不足智能取舍）
- **🖼️ 灵感图 → 主题攻略 / 📷 截图 → 行程**（多模态）：一张氛围图反推主题玩法；一张别人的行程截图直接转成可编辑攻略
- **🚶 城市主题故事漫游**：选城市 + 主题线，用该城**真实 POI** 串成「主题缘起 → 漫游路线 → 故事彩蛋 → 出片贴士」
- **🤔 去哪玩决策助手**：2–4 个候选地纠结时，AI 对比亮点短板，直接给「🏆 推荐」

### ② 约伴：把社交做结构化

- **约伴广场**：跨游玩点浏览所有可加入的旅行，支持城市 / 日期 / 预算 / 余位筛选与排序；**已过期、已满员行程由服务端过滤不展示**（本人发起或已参加的保留入口）
- **发起旅行**：集合点（周边推荐：地铁站 / 公交站 / 景区入口 / 停车场，按距离分组）+ 集合时间 + 人数上限 + 预算，发起成功自动生成邀请链接与海报，并**后台流式生成一份攻略自动关联**
- **旅行群聊**：成员即群成员（不建群表），未读数、图文卡片、表情、AI 助手
- **📍 公平会合点助手**：各成员设出发点，按到集合点的路线耗时 / 距离比较，推荐对所有人都公平的集合位置
- **工具箱**：AA 账单（自动结算谁该给谁多少）、共享物品清单（模板 + ✨AI 按目的地 / 季节 / 天数生成清单）、预算 vs 实际花费

### ③ 行中：随时应变

- **📷 拍照 AI 讲解 + 现场追问**：对着实景 / 文物拍一张，输出「这是什么 → 史实典故 → 传说轶事 → 观赏贴士」（史实与传说分开标注），还能就着讲解连续追问
- **🚨 行程应急重排**：误车 / 闭园 / 天气突变 / 体力不支，描述一句，AI 重排剩余行程并给出调整说明，满意可覆盖保存
- **🔔 出发提醒 + 桌面角标**：本地通知 + 应用角标，组内新消息不遗漏

### ④ 行后：沉淀与内容

- **📜 旅行回忆录**：聚合本次旅行的真实资料（目的地 / 旅伴 / AA 账单结算 / 旅伴评价 / 群聊原话 / 关联攻略）生成图文长文，**群聊金句逐字引用、不编造情节**；行程结束后生成，可**保存（覆盖更新）**与导出长图
- **攻略社区**：公开广场（评分 / 点赞 / 最新排序，城市 / 天数 / 来源筛选）、点赞、两层评论、通知
- **🩺 AI 攻略体检 / 🕘 版本历史一键回退 / 📜 攻略长图导出 / 📅 .ics 日历导出**
- **评价与积分体系**：旅行结束后对攻略评价（好评 +10 / 中评 0 / 差评 −10），攻略评分与发起人积分、等级联动

### ⑤ 社区与管理后台

- **使用指南**：六章节图文指南，新手快速上手
- **管理后台 `/admin`**：数据概览与 7 天趋势、游玩点 / 攻略 / 评论 / 旅行 / 用户管理（筛选 + 批量操作 + 分页）、全局广播、系统配置（高德 / 飞猪 / 百炼 / 支付宝 / 短信 / 实名核验，含连通性测试）、演示数据一键重置

## 效果展示

> 截图来自演示账号（登录页「⚡ 一键体验」进入）的真实运行页面；按「发现 → 规划 → 约伴 → 行中 → 行后 → 社区」顺序排列。

<table>
  <tr>
    <td align="center"><img src="Docs/screenshots/01-home.png" width="200"/><br/>首页 · 城市 + 分类推荐真实游玩点</td>
    <td align="center"><img src="Docs/screenshots/04-guide-detail.png" width="200"/><br/>AI 攻略 · 流式生成 / 详情</td>
    <td align="center"><img src="Docs/screenshots/11-plan-chat.png" width="200"/><br/>AI 旅行管家 · 多轮对话规划</td>
    <td align="center"><img src="Docs/screenshots/03-chat.png" width="200"/><br/>旅行群聊 · AI 助手与工具箱</td>
  </tr>
  <tr>
    <td align="center"><img src="Docs/screenshots/15-narrate-ask.png" width="200"/><br/>拍照 AI 讲解 · 现场追问</td>
    <td align="center"><img src="Docs/screenshots/16-memory.png" width="200"/><br/>旅行回忆录 · 只基于真实数据</td>
    <td align="center"><img src="Docs/screenshots/05-guides-square.png" width="200"/><br/>攻略广场 · 筛选 / 评分 / 点赞</td>
    <td align="center"><img src="Docs/screenshots/07-admin.png" width="200"/><br/>管理后台 · 数据概览与全站管理</td>
  </tr>
</table>

其余 8 张全流程截图（游玩地详情、去哪玩决策、截图变行程、收藏夹成行、城市故事漫游、AI 攻略体检、应急重排、使用指南）见 [`Docs/screenshots/`](./Docs/screenshots)。

## 百炼使用说明

- **模型**：
  - **`qwen-plus`**（后台可切换 `qwen-max` / `qwen-turbo` / `qwen-flash`）——攻略生成、对话规划、决策对比、应急重排、群聊问答与总结、回忆录、攻略体检、清单生成
  - 多模态视觉模型 **`qwen3-vl-plus`**（`BAILIAN_VL_MODEL` 可覆盖）——截图变行程、灵感图变主题攻略、拍照 AI 讲解
- **调用方式**：DashScope OpenAI 兼容端点 `https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions`，服务端 `fetch` + Bearer；攻略生成走 `stream: true` 流式。API Key 仅存服务端 `app_settings.bailian_api_key`（或环境变量兜底），绝不下发浏览器；后台提供 Key / 模型配置与连通性测试
- **使用环节（输入 → 输出）**：
  1. **AI 攻略生成**：游玩点 + 日期 / 天数 / 预算 + 场景硬约束 + 模式 → 流式 Markdown 攻略
  2. **AI 旅行管家**：多轮对话 → 严格 JSON `{reply, ready, destination, city, days, travel_date, budget, tags}`，`ready` 后直接流入攻略生成
  3. **截图变行程 / 灵感图变主题 / 拍照讲解**（多模态）：`image_url + text` → 结构化行程 JSON / 主题解读 JSON / 讲解 Markdown（史实与传说分段）
  4. **攻略体检 / 对话式修改 / 应急重排**：攻略全文（+ 指令 / 突发状况）→ `{score, issues, suggestions}` / 完整新 Markdown / 重排后 Markdown + 调整说明
  5. **收藏夹成行 / 故事漫游 / 决策助手 / AI 清单**：收藏点坐标集合 / 城市 + 主题 / 2–4 个候选 POI / 目的地 + 季节 + 天数 → 多日行程 / 主题叙事 / 对比推荐 / 物品清单 JSON
  6. **群聊 AI 助手与总结**：旅行信息 + 游玩点 + 关联攻略摘录 + 最近群聊 → 群内问答（≤500 字）或「📋 群聊小结」，以群聊消息入库全员可见
  7. **行后回忆录**：真实账单 + 评价计数 + 群聊原话 + 关联攻略 → 图文回忆录
- **飞猪 AI 开放平台**（Skill `flyai`）：`search_poi` 提供真实 POI（城市 + 分类、7 天新鲜度缓存入库），`fliggy_ai_search` 提供飞猪攻略，失败自动回退百炼

## 创新点

1. **AI 贯穿全旅程，而不是单点生成器**：行前 7 个入口 → 行中 2 个应变功能 → 行后回忆录 → 社区质检与迭代，共**近 20 个 AI 场景**，每个场景对应一个真实旅行环节的卡点
2. **「AI 规划」与「真实约伴」打通成闭环**：攻略不是终点——发起旅行时自动生成并关联攻略，参与者进群、集合点 / 时间必填、AA 结算、公平会合点，把"AI 帮我写攻略"升级成"AI 帮我们这趟旅行跑完全程"
3. **AI 输出受硬约束而非自由发挥**：出行场景注入量化规则、攻略只允许引用库内真实 POI、回忆录只允许引用真实账单与群聊原话、拍照讲解强制区分史实与传说——**在发挥与可信之间划了边界**
4. **攻略是可迭代的资产**：三方案对比 → 大纲先行 → 对话式修改 → 自动快照 + 一键回退 → AI 体检 → 导出长图，解决"AI 一次生成不满意就作废"的问题
5. **真实 POI 数据打底**：飞猪 `search_poi` 真实数据自动入库 + 7 天新鲜度策略，兼顾响应速度与 AI 调用成本，避免模型编造不存在的地点
6. **多模态闭环（看 → 做 → 验）**：截图提取行程、灵感图生成主题、实景拍照讲解，全部落到同一个可编辑的攻略数据结构上

## 技术栈与架构

| 层 | 选型 |
| --- | --- |
| 前端 | Next.js 16（App Router）/ React 19 / TypeScript 5（strict）/ Tailwind CSS 4 / shadcn/ui / lucide-react |
| 数据 | PostgreSQL 16 + PostgREST（service-role，经 `@supabase/supabase-js` 访问，不直连 PG）；表结构见 `database/init.sql` |
| AI | 阿里云百炼（通义千问 `qwen-plus` + `qwen3-vl-plus`）；飞猪 AI 开放平台 MCP（HMAC 签名 + `x-ff-ctx` 加密） |
| 地图 | 高德地图 JS API 2.0（GCJ-02，浏览器定位 WGS84 → GCJ-02 转换） |
| 移动端 | H5 移动优先；Capacitor 远程 URL 模式打包 Android / iOS（定位、通知、角标、文件系统、返回键、键盘适配） |
| 部署 | Docker Compose 四容器：`aitravel-db`（postgres:16）→ `aitravel-rest`（PostgREST）→ `aitravel-gateway`（nginx 剥 `/rest/v1` 前缀）→ `aitravel-web`（Next.js，`:8080`） |
| 包管理 | 仅 pnpm（`preinstall` 强制） |

```text
src/
├── app/                 # 页面（/、/admin）+ Route Handlers（/api/**）
├── components/          # poi / guide / trip / chat / tab / map / ui / auth / legal / native ...
├── hooks/               # use-user / use-geolocation / use-history-layer / unread-store / use-auth-config
├── lib/                 # 类型、API 封装、坐标转换、分享/海报/日历/长图、出行场景约束 ...
└── server/              # 业务编排：pois / guides / trips / chat / trip-tools / reviews / notifications / demo ...
database/                # init.sql（建表）、seed.sql（示例数据）、migrations/
deploy/local/nginx.conf  # 本地网关反代配置
android/  ios/           # Capacitor 原生工程
Docs/                    # 全部产品与工程文档 + screenshots/
```

更细的模块地图见 [`AGENTS.md`](./AGENTS.md)，数据库表与字段见 [`Docs/数据库设计.md`](./Docs/数据库设计.md)。

## 快速开始

### 环境要求

- Node.js ≥ 20 LTS（推荐 22）、pnpm ≥ 9
- Docker 与 Docker Compose（一键部署方式）

### 方式一：Docker Compose 一键启动（当前部署方式）

```bash
git clone https://github.com/w13113166277-coder/AIJourneys.git ai-travel && cd ai-travel
# 1. 生成本地密钥（DB 密码 / PostgREST JWT / Supabase 兼容 anon+service_role JWT / 后台密码）到已 gitignore 的 deploy/local/secrets.env
node scripts/gen-local-secrets.mjs
cp .env.example .env            # 其余非密钥项（填 COZE_SUPABASE_URL 等即可；同名密钥以 secrets.env 为准）
docker compose up -d db         # 2. 起数据库（postgres:16，绑定 127.0.0.1:5432）
docker exec -i aitravel-db psql -U aitravel -d aitravel < database/init.sql   # 3. 建表（幂等）
docker compose build web && docker compose up -d   # 4. 构建并启动全部 4 个容器
```

打开 <http://127.0.0.1:8080>；管理后台 <http://127.0.0.1:8080/admin>（账号与初始密码在 `deploy/local/secrets.env` 的 `ADMIN_USERNAME` / `ADMIN_PASSWORD`，请勿提交该文件；登录后立即改密）。

> 数据库三件套、systemd 自启、PostgREST 自签 JWT、备份恢复与排障详见 [`Docs/本地部署与运维.md`](./Docs/本地部署与运维.md)。

### 方式二：本地开发

```bash
pnpm install
cp .env.example .env            # 填好数据库三件套
pnpm run dev                    # 本地开发（热更新）
pnpm run build && pnpm run start
```

### 配置 AI 与地图能力

登录管理后台 → **系统配置**，填写以下 Key 即可跑通全部能力（优先级高于环境变量，持久化在 `app_settings` 表）：

- **高德**：JS Key / Web 服务 Key（地图与 POI 搜索、地理编码）
- **飞猪**：`FLYAI_API_KEY`（真实 POI 与飞猪攻略）
- **百炼**：`bailian_api_key`（通义千问 / qwen3-vl-plus）
- 可选：支付宝登录、阿里云短信、实名核验凭据（对应入口默认由功能开关关闭，配置后开启 `ALIPAY_LOGIN_ENABLED` 等开关即可恢复）

### 初始化与演示数据

- 建表：`database/init.sql`（全表建库 SQL，幂等）；示例数据：`database/seed.sql`（6 个测试账号 + 示例游玩点）
- 演示数据：登录页「**⚡ 一键体验**」（或 `POST /api/auth/demo-login`）幂等写入——10 个演示用户、10 篇攻略（公开 + 私密混合，带评分 / 点赞）、8 个旅行（可加入 / 满员 / 已过期 / 已结束）、每个旅行 2–4 位参与者 + 5–10 条群聊消息（含 AI 助手消息）、AA 账单、攻略评价、收藏、通知与旅行回忆录，可直接验证「过期 / 满员不展示」「满员不可加入」「已结束行程生成回忆录」等规则
- 测试账号（密码 `Test1234`）：`traveler_chen` / `hiker_wang` / `photo_liu` / `foodie_zhao` / `backpack_sun` / `citywalk_zhou`

> 登录方式：当前默认**用户名密码**注册 / 登录 + 演示账号一键体验；手机号验证码、支付宝一键登录、微信授权与实名认证代码均已实现，由功能开关与后台凭据控制是否展示（`Docs/` 中相关说明按开启状态编写）。演示环境不含真实用户数据，所有演示账号与内容均为虚构。

## 体验建议（无需注册）

1. 打开网站 → 弹窗点「**⚡ 一键体验**」直接进入**演示账号**（自带示例数据）
2. 「攻略」Tab →「🤖 AI 旅行管家」聊一句出行需求 → 一键生成攻略
3. 首页点任意游玩地 → 「📷 拍照讲解」拍 / 传一张实景图 → 看识别与讲解 → 现场追问
4. 「攻略」Tab →「🚶 城市故事漫游」选城市 + 主题 → 生成带故事线的漫步攻略
5. 游玩地详情 → 发起或参加一次旅行 → 进群聊点 🤖 问 AI、打开 🧰 工具箱看 AA 账单与公平会合点

## 文档

| 文档 | 内容 |
| --- | --- |
| [`Docs/功能说明.md`](./Docs/功能说明.md) | 全功能规格与交互说明 |
| [`Docs/数据库设计.md`](./Docs/数据库设计.md) | 表结构、索引、约束与外键关系 |
| [`Docs/API文档.md`](./Docs/API文档.md) | 全部 Route Handler 入参 / 出参与错误码 |
| [`Docs/管理后台使用说明.md`](./Docs/管理后台使用说明.md) | 后台各页面操作与 Key 获取方式 |
| [`Docs/用户使用指南.md`](./Docs/用户使用指南.md) | 用户视角完整操作指南（`Docs/用户使用指南.md`） |
| [`Docs/本地部署与运维.md`](./Docs/本地部署与运维.md) | 云 / 本地 / Docker 三种部署、环境变量、备份恢复与排障 |
| [`Docs/Capacitor打包指南.md`](./Docs/Capacitor打包指南.md) | Android / iOS 原生打包步骤 |
| [`Docs/测试报告.md`](./Docs/测试报告.md) | 测试账号、数据清单与断言结果 |
| [`Docs/参赛issue正文.md`](./Docs/参赛issue正文.md) | 参赛 issue 正文（功能、百炼使用说明、效果展示、踩坑记录） |
| [`Docs/飞猪AI旅行创新大赛参赛说明.md`](./Docs/飞猪AI旅行创新大赛参赛说明.md) | 参赛说明与演示步骤 |

## 工程与体验

- **移动端优先**：底部 Tab、历史层栈（左右边缘滑动 / 返回键逐层关闭）、骨架屏、下拉刷新、抽屉进出场动画、44px 触控目标、`role="alert"` 无障碍播报
- **可打包成 App**：Capacitor 远程 URL 模式，已接入定位 / 本地通知 / 角标 / 文件系统原生插件（Android 已产出安装包，iOS 工程与原生桥已就绪，待 macOS 构建）
- **一键部署**：Docker Compose 四容器（Postgres + PostgREST + nginx + Next.js），`docker compose up -d` 起全套
- **质量保障**：TypeScript strict 全量检查、ESLint / Stylelint、`pnpm run validate`

## 安全、隐私与合规

- 服务端密钥（数据库 service-role、飞猪 Key、百炼 Key、支付宝私钥、短信 / 实名 AccessKey）只允许保存在服务端环境变量或数据库 `app_settings` 中；**不随仓库提交，不下发浏览器**
- 用户协议与免责声明需注册 / 登录时勾选同意并记录版本；发起 / 参加旅行前弹出安全提醒确认（防诈骗 / 人身财产安全 / 免责声明）
- 演示数据与演示账号均为虚构；数据库备份（`backups/*.sql`）仅本地生成，已加入 `.gitignore`
- 部署凭据（DB 密码 / PostgREST JWT / 后台密码）由 `node scripts/gen-local-secrets.mjs` 生成到 `deploy/local/secrets.env`（已 gitignore，不入库）；容器部署已在 `docker-compose.yml` 强制关闭模拟登录 / 后台免密登录；公网部署请按 [`Docs/本地部署与运维.md`](./Docs/本地部署与运维.md) 加固

## 参赛信息

- **大赛**：2026 飞猪 AI 旅行创新大赛
- **项目**：AI旅行 —— AI 攻略 + 约伴出行的一站式旅行平台
- **团队**：AI旅行（个人开发者）
- **许可**：本项目公开用于参赛展示与学习交流；引用的飞猪、阿里云百炼、高德地图等第三方服务与数据遵循各平台条款

---

如果这个项目对你有帮助，欢迎 ⭐ Star 支持一下。
