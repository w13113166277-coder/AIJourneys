# AI旅行 · 智能推荐与约伴出行

基于飞猪 AI 数据的智能旅行 H5：定位/搜索确认位置 → 智能推荐周边游玩点（自动入库）→ AI 一键生成游玩攻略或自定义模板攻略 → 保存攻略、发起或加入同行旅行（集合点+集合时间必填、旅行群聊）→ 参与者评价攻略（好评+10/差评-10）→ 发起人积分等级与禁发起体系。支持 Capacitor 远程 URL 模式打包 App。项目文档见根目录 `Docs/`（README/功能说明/数据库设计/管理后台使用说明/API文档/测试报告/Capacitor打包指南/本地部署与运维）；全表建库 SQL 见 `database/init.sql`（+`seed.sql` 示例数据）。

## 项目概览

- **产品名**：AI旅行
- **形态**：Next.js 16 App Router；用户端 `/` 移动端优先单页 H5（桌面端居中手机画布）；管理后台 `/admin` 桌面优先
- **核心闭环（位置→推荐→入库）**：浏览器定位（WGS84→GCJ-02）或页头搜索（高德 POI 代理）确认位置与城市 → `GET /api/pois` 按「城市+分类 tab」检查 DB 新鲜度（同城市同 tab 有 ≥3 条且 6h 内更新则直接读库）→ 过期则服务端调飞猪 `search_poi` → 规范化（分类映射 category_tab、坐标 WGS84→GCJ-02）→ upsert 入库（poi_id 优先、否则 name+city）→ 返回带距离的列表。**用户端只展示 DB 中的推荐游玩点，界面不出现「飞猪」字样**
- **自定义旅行地（推荐列表首位入口）**：`PoiList` 四种渲染态（loading/error/空/正常）首位常驻虚线薄荷边框 CustomEntryCard → `custom-place-sheet.tsx`（高德搜索防抖候选 / 地图点击逆地理选点（AMapLoader 动态 import 防 SSR）/ 纯手输名称；无坐标时服务端地理编码补全、失败不阻断）→ `POST /api/pois/custom`（需登录 401；name 1-128，lat/lng 必须成对否则 400 BAD_LOCATION）→ `pois-repo.createCustomPoi`（source/category_tab='custom'、city 默认"自定义"、name+city+source 幂等、geocodeAddress 补坐标）→ onCreated 自动开详情 + `autoOpenCreateSignal` 拉起发起表单。**推荐流隔离**：listPois/countFreshPois/nearestPoiCity 均 `.neq(source,'custom')`，地图 marker 源自推荐列表天然不含；自定义点无图用 📍 渐变占位、显示「📍 自定义地点」徽章、隐藏价格；无坐标时 gather-point-picker center=null 兜底默认城市中心
- **去哪玩决策助手**：推荐列表 ≥2 条时显示「🤔 纠结去哪？AI 帮你选」横幅（PoiList DecideEntryCard，onDecide prop）→ `decide-sheet.tsx`（候选多选 2-4 默认勾前 2/天数 1-5/人均预算/偏好 ≤200 字）→ `POST /api/pois/decide`（匿名；百炼对比候选名称/城市/类型/价格/简介，输出「🏆 推荐」+逐候选点评+决策建议 ≤500 字；有效候选 <2 404；未配置 503 AI_NOT_CONFIGURED）→ 结果页 Markdown + 「🏆 去 XXX 看看」直跳详情（**关抽屉后延迟 80ms 再开详情**避免历史层异步 back 冲突）+ 其余候选快捷查看 chips；推荐匹配=markdown 前 80 字包含候选名
- **AI 攻略 + 自定义攻略**：游玩点详情 → 「AI 攻略」对话框填日期/天数/预算 → 服务端优化提示词优先调百炼通义千问（`bailian-service.ts`，未配置回退飞猪 `fliggy_ai_search`）返回 markdown 攻略；**流式生成**：前端默认走 `POST /api/guides/generate-stream`（SSE `delta/done/error` 事件，`bailian-service.streamGuideMarkdown` stream:true 逐字回调），guide-sheet 生成中实时渲染 Markdown（100ms 节流批量 setState 防抖），客户端断开 abort 上游；原 JSON 路由 `/api/guides/generate` 保留；或切换「自己写」按结构化模板（每日行程必填；**交通/住宿单选 chips、注意事项/推荐理由多选 chips**，各留补充文本框，`joinChipField` 合并）填写，服务端 `buildCustomGuideMarkdown` 拼装统一 markdown。`guides.source`（ai/custom）标识来源，列表/详情展示标识，按 **score desc + created_at desc** 排序；title 缺省服务端自动生成。**AI 体验增强**：①**出行场景模式** `src/lib/guide-tags.ts`（kids 带娃/elder 带老人/photo 出片/food 美食/chill 慢游/rush 特种兵 6 key，每个注入**量化硬约束** prompt 而非泛泛偏好——如带娃每天≤3 个点+午休、带老人单次步行≤800 米、特种兵每天 4-6 个点早出晚归；AI 表单 chips 最多选 3，generate/generate-stream/generate-plans/outline body `tags` 经 `guideTagPrompts` 拼入提示词）；②生成中**停止按钮**（abort 上游流式+回表单，可调整参数重试）；③结果页**对话式修改**（`POST /api/guides/revise` markdown 10-30000+instruction 1-300 → 百炼只改相关部分输出完整新 markdown，服务端剥围栏重提取标题）；④**截图变行程（多模态）**第三页签「📷 截图变行程」（选图 → Canvas 逐级压缩 ≤1600px JPEG ≤2MB → `POST /api/guides/from-image` 需登录，`bailian-service.visionText` 走 **qwen3-vl-plus**（env `BAILIAN_VL_MODEL` 可覆盖；旧 qwen-vl-max/plus 已下线 404）严格 JSON 提取 {is_trip,title,days,dailyPlan,transport,accommodation,tips,reason}，非行程图 400 NOT_TRIP_IMAGE → 预填「自己写」表单+天蓝提示条，核对后保存）；⑤**AI 攻略体检**详情页（`POST /api/guides/:id/checkup` 需登录 → {score 0-100, summary≤40字, issues[level high/medium/low]≤5, suggestions≤4}，健康分圆环 ≥85 薄荷/≥60 阳光橙/否则珊瑚+分级徽章+💡改进建议，可重新体检；未登录 guard('checkup')→pendingActionRef 登录后续做，doCheckup 为 useCallback 且定义须在续做 effect 之前（deps 数组渲染期求值防 TDZ））
- **AI 攻略深度增强（三方案/大纲/历史回退/灵感图/拍照讲解）**：①**⚖️ 三方案对比生成** `POST /api/guides/generate-plans`（匿名；poi_id/travel_date/days 1-10/budget/tags≤3 → `guides-service.generateGuidePlans` **仅百炼通道**，结构化输出【对比】【推荐】【理由】+【方案:save/comfort/luxury】三档 markdown，`parsePlansResult` 剥围栏按标记切段→`GuidePlansResult`；前端 `guide-plans.tsx` 三档并排+对比表+AI 推荐，选档进 guide-sheet 保存；未配置 503 AI_NOT_CONFIGURED/远程 502）；②**📋 大纲先行** `POST /api/guides/outline`（匿名；同参+note≤300 → `generateOutline` 出每日骨架 markdown，前端确认/调整后再走 generate-stream 展开全文；<10 字 502）；③**🕘 修改历史与一键回退** `guide_versions` 表（append-only：guide_id FK cascade/title/content/note 来源/created_at，index guide_id）——`POST /api/me/guides/:id/revise`（仅作者；instruction 1-300 → `reviseGuideMarkdown` 百炼局部重写，改前 `snapshotGuideVersion(note=AI 修改：…)` 再 `updateGuide`）、`PATCH /api/me/guides/:id` 标题/内容变化时自动 `snapshotGuideVersion(note=手动编辑)`、`GET /api/me/guides/:id/versions`（仅作者，最新在前≤20，`listGuideVersions`）、`POST /api/me/guides/:id/versions/restore`（仅作者；version_id → `restoreGuideVersion` **回退前再快照当前版 note=回退前自动备份**，回退本身可再回退；VERSION_NOT_FOUND 404）；前端 guide-detail-view 作者「AI 修改」「历史版本」按钮+BottomSheet；④**🖼️ 灵感图变主题攻略** `POST /api/guides/from-inspiration`（需登录 401；image dataUrl jpeg/png/webp≤2.8M base64/days 1-10 默认 2/budget → `inspiration-service.guideFromInspiration`：qwen3-vl-plus 解构氛围 JSON{vibe/mood/elements/season/palette/scene_keywords/suggested_cities}→`pois-repo.matchPoisForInspiration` 按关键词+城市库内匹配≤3 个→最佳匹配地 chatText 生成主题攻略 markdown（氛围解读/每日行程/出片建议/贴士）；无匹配返回 pois:[]+markdown:null；前端 `inspiration-sheet.tsx`，guides-panel 横幅入口）；⑤**📷 拍照 AI 讲解** `POST /api/pois/:id/narrate`（需登录 401；image dataUrl → `bailian-service.visionText` qwen3-vl-plus，NARRATE_SYSTEM 严格区分史实/传说，输出「你拍到了什么/史实典故/传说轶事/观赏贴士」markdown，maxTokens 2000/90s；前端 `photo-narrate-sheet.tsx`，poi-detail-sheet CTA「讲解」按钮，未登录 onRequireLogin）。**共享工具** `src/components/guide/guide-shared.tsx`（`compressImage` Canvas 逐级压缩≤2MB + `PublicToggle`，从 guide-sheet 抽出以打破 guide-sheet↔guide-plans 的 import/no-cycle）
- **AI 全旅程增强（行前对话规划/收藏成行/主题漫游 · 行中应急重排/现场追问 · 行后回忆录）**：①**🤖 AI 旅行管家对话规划** `POST /api/guides/plan-chat`（需登录 401；messages[{role user|assistant,content≤2000}]≤20 → `plan-chat-service.planChat`：BUTLER_SYSTEM 多轮对话每次只问 1-2 关键问题、目的地+天数明确即 ready（ready 时 reply 仅一句简短确认不再追问），严格 JSON{reply,ready,destination,city,days,travel_date,budget,tags}→`resolveDestination` 先 `pois-repo.findPoiByName` 库内匹配、否则 `createCustomPoi` 地理编码建点 → 返回 `PlanSpec`；前端 `plan-chat-sheet.tsx` 对话气泡+快捷开场白，ready 后「行程已就绪」spec 卡→`generateGuideStream` 流式展开全文→保存；guides-panel 横幅入口）；②**🧳 收藏夹一键成行** `POST /api/guides/from-favorites`（需登录；poi_ids≤20 可选/默认全部收藏、days 1-10 默认 2、budget、travel_date 默认一周后、tags≤3 → `listFavoriteIds` 无收藏 400 NO_FAVORITES → 选中∩收藏取≤12 个 `getPoiRow` → `guides-service.generateGuideFromPois` 按坐标地理顺路串多日行程（跨城市说明城际交通、天数不足取舍、注入场景硬约束）；前端 `favorites-to-trip-sheet.tsx` 收藏勾选+全选/全不选+天数/预算/日期/场景 chips，**useEffect[open] 重置 selected 修复异步收藏加载**，me-panel「我的收藏」标题「一键成行」按钮入口）；③**🚶 城市主题故事漫游** `POST /api/guides/story-walk`（匿名；city≤64/theme≤40 默认「城市印象」/days 1-3 → `guides-service.generateStoryWalk`：`pois-repo.listPoisByCity` 取该城市≤8 个真实游玩点（排除 custom、poi_level 降序）→ STORY_WALK_SYSTEM 一条主题线串起「主题缘起/漫游路线/故事彩蛋/出片与贴士」，史实与传说区分、只用给定真实 POI；无 POI 返回 markdown:null；前端 `story-walk-sheet.tsx` 城市/主题 chips+天数，guides-panel 横幅入口）；④**🚨 行程应急重排** `POST /api/guides/replan`（匿名；markdown 10-30000+disruption≤300+from_day 1-30+condition≤200 → `guides-service.replanGuideMarkdown` 百炼按突发状况重排剩余行程，返回 {title,markdown,changes_summary}；前端 `guide-replan-sheet.tsx`，guide-detail-view 作者「行程应急重排」按钮（误车/闭园/天气突变），重排后可 `updateMyGuide` 覆盖保存）；⑤**💬 拍照讲解·现场追问** `POST /api/pois/:id/narrate/ask`（需登录；question≤300+context 讲解原文≤8000+history≤6 轮 → ASK_SYSTEM 基于讲解上下文连续问答，严格区分史实/传说、≤300 字、不重复整段讲解；前端 photo-narrate-sheet 讲解结果下「现场追问」对话线程+快捷问题 chips）；⑥**📜 行后旅行回忆录** `POST /api/trips/:id/memory` 生成、`GET/PUT /api/trips/:id/memory` 读取与保存（均仅参与者；**行程结束后 depart_date<今天才可生成/保存否则 400 TRIP_NOT_FINISHED**；保存写 `trip_memories` 表，trip_id 唯一、重复保存即覆盖）→ `trip-memory-service.generateTripMemory` 聚合旅行信息/参与者/AA 账单结算/旅伴评价计数/群聊原话/关联攻略 → MEMORY_SYSTEM 生成「旅程速写/那些天/账单记忆/群聊金句/旅伴评价/写在最后」600-1200 字图文回忆，**只基于真实数据、群聊金句逐字引用、评价仅计数不编造原话**，返回 {title,markdown,stats}；前端 `trip-memory-sheet.tsx`，trips-panel 已结束行程（trip_status='past'）「生成旅行回忆录」按钮，面板打开优先展示已保存版本，「保存回忆录」持久化/覆盖并支持长图导出）。**六项中仅回忆录新增 `trip_memories` 表（trip_id 唯一），其余复用现有表**
- **攻略评分 + 用户积分等级**：`guides.score` 初始 0；旅行参与者对发起人该次旅行关联攻略评价（`POST /api/trips/:id/review`，好评+10/中评0/差评-10，**行程结束后即 depart_date < 今天才可评，否则 400 TRIP_NOT_FINISHED**；同成员同攻略同旅行仅一条可改评，按差值结算 guides.score 与发起人 `users.points` 等额联动；仅参与者否则 403 NOT_PARTICIPANT；自评 400 SELF_REVIEW）。用户等级 `level=max(0,floor(points/100))`（`src/lib/level.ts`）。**禁发起**：积分 <0 触发 30 天禁发起（`users.create_trip_banned_until`，前端提示+后端 403 TRIP_CREATE_BANNED），到期 `refreshBanIfExpired` 积分清零恢复（原始需求「低于100禁」与「初始0」矛盾，按此自洽方案实现）
- **约伴体系**：基于游玩点发起旅行（**表单点选化**：日期快捷单选 chips 明天/本周六/下周六 + 「想说的话」多选短语 chips + 预算单选档位 chips（不限/¥100/¥300/¥500/¥1000/自定义），点选与补充文本合并存 note/budget；出发日期+人数上限+**集合点/集合时间必填**，发起人自动占 1 席）→ **发起成功弹 `trip-created-dialog.tsx`：行程摘要+邀请链接 `/?poi=&trip=`（`buildTripShareUrl`/`copyText` 于 `src/lib/share.ts`，复制 Clipboard+execCommand 兜底、`navigator.share` 系统分享降级复制、进入群聊/查看行程；**弹窗内自动流式生成 AI 攻略（1/2/3 天切换/停止/重试/实时预览）→ 自动保存公开攻略并 `linkTripGuide` 关联旅行 → 「查看攻略/✏️ 编辑攻略」直达（autoEdit 自动开编辑面板）**；z-[3000] 高于抽屉 z-2000；幂等 created:false 不弹）；落地页 home-app.tsx 解析参数开详情，PoiDetailSheet `highlightTripId` 滚动居中+薄荷环高亮 4s，消费后 replaceState 清理** → 其他用户登录后参加（幂等）→ 参与者留言板 + **旅行群聊**（仅参与者）→ 我的行程/取消报名；**发起人退出=旅行解散**（级联删参与者+留言+群聊消息）；0 人旅行级联删除；首次发起/参加需绑定手机号（用户档案自动带入）
- **集合点 + 集合时间（必填）**：发起旅行表单须选集合点（`gather-point-picker.tsx`：**打开即以旅行游玩点坐标为基准调 `/api/search/gather-around` 拉取周边推荐，横向卡片展示名称/地址/距游玩点距离；推荐按「地铁站（2km，多出口 stationKey 聚合为站点）→公交站→景区入口/游客中心/广场→停车场出入口」分组配额（3/3/2/2，不足按距离补齐）交织取数**；另有高德搜索候选 + 地图点击选点（Geocoder 逆地理解析地址），坐标 GCJ-02）与集合时间（datetime-local，与出发日期联动默认 09:00）；trips 存 `gather_place_name/gather_lat/gather_lng/gather_at`；后端缺项 400 `GATHER_REQUIRED`（fields 逐字段提示）；详情/加入确认/我的行程/群聊入口均展示集合信息
- **旅行工具箱（AA 账单/物品清单/预算/公平会合/出发提醒）**：`src/server/trip-tools-repo.ts` + `src/app/api/trips/[id]/tools/`（`_shared.ts` 的 `requireTripParticipant` 统一 401/404/403 鉴权 + `buildBill`）。**金额一律整数元**。`trip_expenses`（title/amount/payer_id+name 快照/split_type `all|custom`/creator_id，cascade）+ `trip_expense_members`（仅 custom 写，复合 PK；all 按当前参与者动态均摊，余数计入排序首位；退出者历史账目保留）；`settleExpenses` 返回 `{total, members:[{user_id,name,paid,share,balance}]}`，balance 正=应收回负=应补。`trip_checklist_items` 共享勾选（checked 全员同一状态），首次 GET 自动初始化 `CHECKLIST_TEMPLATE` 10 项（幂等），自定义可删、模板只可取消勾选。trips 加 `budget/actual_cost`（整数元，发起表单选填预算）/`reminder_sent`；`GET /api/trips/:id/tools/budget` GET/PATCH。**出发提醒**：`GET /api/cron/trip-reminders`（可选 CRON_SECRET）扫描明天出发+open+未提醒→全员写 notification `type=trip_reminder`（link `?poi=&trip=`）置标记幂等；`/api/me/trips` GET 时 fire-and-forget 惰性兜底。前端 `src/components/trip/trip-tools.tsx`（四 tab 面板：AA 结算/清单进度/预算对比/公平会合），入口=poi-detail-sheet TripRow「🧰工具箱」（view 状态机 `{kind:'tools'}` 分支）+ chat-room 头部「🧾账单」BottomSheet。**AI 智能清单**：`POST /api/trips/:id/tools/checklist/ai`（仅参与者；百炼按目的地/出发月份季节/天数/游玩点类型生成 8-14 项专属物品，分类证件财物/电子设备/衣物/药品/其他，与现有按名称去重后批量入库 source=custom，≤16 项/次，返回 added）→ trip-tools 清单页「✨ AI 生成」按钮。**📍 公平会合点助手**：成员在「会合」页设出发点（`PATCH /api/trips/:id/departure` 仅参与者；place_name≤120+lat/lng 须同时给或同时清空，`trips-repo.setDeparturePoint` 写 `trip_participants.depart_place_name/depart_lat/depart_lng` GCJ-02）→ `GET /api/trips/:id/tools/fairness`（仅参与者；`trip-fairness.computeTripFairness`：`listParticipantsWithDeparture` 取各成员出发点 → `amap-service.routeDurationSeconds` 高德公交优先/步行降级算到集合点耗时（每人 150ms 间隔防 QPS，进程内 60s 缓存 key=trip+集合点+出发点签名）→ 汇总 min/max/spread/avg + verdict（spread≤15 fair/≤30 ok/否则 unfair，<2 人 unknown）+ suggestion；返回 `{gather, members:[{departure,duration_min,status ok|unset|unreachable}], summary}`）；前端会合页展示集合卡+成员耗时列表+公平性结论+「刷新」
- **旅行群聊**：**复用 trips 作为群聊实体，不建群表**（发起=建群、加入=进群、退出=退群、解散=级联删）；`chat_messages` 消息表（content ≤500）；`trip_participants.last_read_at` 已读模型——未读数 = last_read_at 之后非本人消息数（`chat-repo.getUnreadCounts` 批量分组统计）；仅参与者可拉取/发言/标已读/删消息（403 NOT_PARTICIPANT）；**消息删除**：本人可删自己消息，发起人可删任意（`chat-repo.deleteChatMessage`，403 FORBIDDEN）；前端 `chat-room.tsx`：按天时间线（`formatChatDay` 分隔 + 5min 间隔 `formatChatClock`）+ **连续消息合并（同一发送者 ≤5min 且无日期/时间分隔 → compact：他人消息隐藏头像（w-6 占位保持对齐）与昵称、气泡间距 mb-2.5→mb-1）**、发送中/失败重试（failed 气泡点击重试）、点击气泡操作条（复制/删除）、成员抽屉（👑发起人/我/人数/退群解散二次确认→`leaveTrip`→onLeftTrip 回调关闭刷新）、linkify 链接渲染、😊快捷表情条（按钮 h-10 w-10 触控）、行程结束徽章、滚顶自动加载更早、乐观更新 pending、5s 轮询 after_id 增量、进入自动已读、消息容器 overscroll-contain 防滚动穿透；入口=旅行详情 TripRow「💬群聊」按钮（传了 onOpenFullChat 时开全屏 chat-view，否则 poi-detail-sheet 内部 view 状态机 `{kind:'chat'}` 分支）+ 我的行程卡片群聊按钮（带未读角标 99+）；chat-view 返回按钮 h-10 w-10；**ChatRoom 根元素必须 `h-full w-full flex-1`（ChatView 的 flex-1 包装 div 非 flex，仅 flex-1 会塌缩导致输入条悬空半屏）**；**键盘适配**：capacitor-init visualViewport 监听写 `--vvh`（像素）/`--vvt` 并置 `data-kb-open`（innerHeight-vv.height>120 判定），附加 window resize + focusout 350ms 延迟双保险（微信 X5 键盘收起 vv resize 不可靠）；chat-room 输入条 paddingBottom 用 `var(--kb-safe, env(safe-area-inset-bottom))`，globals.css `[data-kb-open]{--kb-safe:0}` 键盘弹起时消除安全区缝隙；**群聊 AI 旅行助手**：输入条 🤖 按钮切换 AI 提问模式（placeholder/发送图标联动）→ `POST /api/trips/:id/chat/ask-ai`（仅参与者；未配置百炼 503 AI_NOT_CONFIGURED）→ `chat-ai-service.answerTripQuestion`：提问以本人消息入库 → 组装上下文（旅行信息+游玩点+关联攻略摘录 1500 字+最近 20 条群聊，集合时间转北京时间）→ `bailian-service.chatText`（maxTokens 600/60s）→ 回复以系统账号入库（openid `system:ai-assistant`，`ensureAiAssistantUser` 幂等建号+进程缓存，**非参与者不占席位**；AI 失败回致歉消息不抛错）；消息 `is_ai` 标记由 `toMessageItems` 按 openid 判定，前端 🤖 渐变头像+AI 徽章+薄荷渐变气泡+「AI 助手正在思考…」气泡；乐观提问与 5s 轮询按 user+content 去重（AI 耗时 >轮询间隔，轮询可能先带回真实提问）；**群聊 AI 总结**：顶部 ✨ 按钮 → `POST /api/trips/:id/chat/summarize` → `chat-ai-service.summarizeTripChat`（最近 100 条非卡片非 AI 消息 → 百炼「📋 群聊小结」📌 讨论要点/✅ 待办事项/❓ 未决问题，以 AI 助手身份入库全员可见；无有效消息回友好提示；未配置百炼 503）
- **Capacitor App 打包（远程 URL 模式）**：骨架已交付 `capacitor.config.ts`（appId com.aitravel.app、server.url 指向线上域名、allowNavigation 放行 *.coze.site/*.supabase.co/*.amap.com/*.alipay.com、androidScheme https、webDir www 占位）+ `android/` + `ios/` 工程；插件 @capacitor/{keyboard,haptics,status-bar,app,clipboard}（8.5.3）；AndroidManifest：INTERNET/VIBRATE/WRITE_EXTERNAL_STORAGE(maxSdkVersion=28) + adjustResize；`src/components/native/capacitor-init.tsx`（动态 import 插件避免 SSR）：focusin 320ms 后 scrollIntoView 键盘兜底、visualViewport --vvh、原生环境状态栏 #F6FBF7 LIGHT、backButton history.back；打包步骤见 `Docs/Capacitor打包指南.md`（云端无法真打包）
- **移动端底部 Tab 导航（<768px 窄屏显示）**：home-app.tsx 维护 `activeTab`（home/guides/trips/messages/me）+ `visitedTabs`（懒挂载后常驻，切回首页保留地图中心/搜索/抽屉状态）；`src/components/layout/bottom-nav.tsx` 固定底部 safe-area 避让，行程/消息 Tab 未读角标（99+）；**BottomNav 常驻挂载不卸载 + z-[2100]（高于 BottomSheet 2000、低于 trip-created-dialog 3000），抽屉/弹层打开时导航可见可点；全屏覆盖层（fullChat/guideDetailId/overviewOpen）打开时传 `hidden` prop 下滑隐藏避让（translate-y-[105%]+opacity-0+pointer-events-none，200ms 过渡，aria-hidden），避免条件卸载导致的闪烁跳动**；`BottomSheet` 面板底部移动端预留 `pb-[calc(env(safe-area-inset-bottom)+58px)]`（58px=导航 52+间隙，桌面端 md: 还原），抽屉打开时内容不被导航遮挡；**抽屉打开时切 Tab：switchTab 先关抽屉并延迟 80ms 再切（见历史层栈异步 back 冲突）**。Tab 面板在 `src/components/tab/`：guides-panel（推荐流+我的攻略）、trips-panel（我的行程+评价）、messages-panel（有群聊的行程汇总）、me-panel（资料/实名/积分/协议/收藏/登出）。全屏覆盖层（guide-detail-view、chat/chat-view）由 home-app.tsx 顶层渲染，**wrapper z-[2050] 高于详情抽屉（从详情开群聊/攻略时直接盖上，抽屉不关、历史层自然叠加，返回可回详情）**。**未读全局 store**：`src/hooks/unread-store.ts`（订阅/发布 + unreadUpdated 自定义事件，me/trips 拉取后发布，发消息/标已读后刷新，底部角标与各面板共用）。公开推荐攻略接口 `GET /api/guides/recommended?page&page_size`（score desc+created desc，`src/server/guides-repo.listRecommendedGuides`）
- **移动端窄屏布局要点（分享落地页错位修复）**：①**顶部安全区**：所有页面顶部头部必须避让系统状态栏——首页顶栏 `pt-[calc(env(safe-area-inset-top)+1rem)]`，Tab 面板/全屏覆盖层头部统一用 globals.css 的 `.safe-top` 类（guides/trips/me/messages-panel、chat-view、map-overview、guide-detail-view 均已接入）；②**TripRow 行程卡两行布局**（poi-detail-sheet）：第一行=日期标题（`shrink-0 whitespace-nowrap` 防竖排，title 可 truncate）+昵称/Lv/实名/攻略分（flex-wrap）| 右侧固定=主状态（我要参加/已参加徽章）+分享图标；已参加功能按钮（群聊/工具箱/留言/发群聊）**独立第二行 `flex-wrap`**——一行挤 6 元素会溢出右边界并把日期区压成竖排（历史 bug）；③**BottomSheet 内容滚动区 `overflow-x-clip`** 防子元素横向溢出撑宽抽屉；④抽屉内内容区 `overflow-y-auto` 可完整滚动，底部导航常驻不被遮；⑤**详情抽屉用 BottomSheet `size='tall'`（h-[76vh]，poi-detail-sheet）——顶部露出 24% 显示顶栏搜索栏+地图上部，解决「半浮层覆盖搜索栏/地图」反馈；沉浸式内容（帮助/攻略编辑等表单）仍用 full=92vh，auto=max-h-88vh**
- **历史层栈（右滑/返回键）**：`src/hooks/use-history-layer.ts`——覆盖层打开 pushState（`{historyLayer,layerId}`）+ 计数 `window.__historyLayerCount`，popstate 时关闭，主动关闭仅当栈顶是自己才 history.back。全屏覆盖层用该 hook；`BottomSheet` 内置接入并支持抓手下拉关闭（>90px）；`src/components/native/edge-swipe-back.tsx` 边缘右滑（左缘 24px 起手、dx>80、横向主导、存在覆盖层才触发，避免地图/列表冲突），Capacitor backButton 与 Escape 也走同一栈。**⚠️ 异步 back 冲突（重要）**：`history.back()` 是异步 traverse——同一批次内「A 层关（cleanup 排队 back）+ B 层开（push 同步执行）」时，back 执行会把新 push 的 B 层弹掉、popstate 误关 B。规避模式：①**层级叠加代替互斥关闭**——详情抽屉(z-2000)上开全屏群聊/攻略(wrapper z-[2050])时不关抽屉，历史栈自然叠加；②必须「关 A 开 B」时**延迟 80ms 再开 B**（等 back 的 popstate 派发完），已应用点：switchTab（detailOpenIdRef 判断，先关抽屉延迟切 Tab）、ChatView onOpenCard→详情、TripCreatedDialog「进入群聊」
- **登录态持久化**：会话 30 天（`SESSION_TTL_MS`），cookie 选项统一由 `sessionCookieOptions(expiresAt)` 生成（所有登录路由 register/password-login/dev-login/sms/wechat/alipay callback 使用）；`getCurrentUserTouchSession()` 在 `/api/auth/me` 中查询，剩余 <7 天（`SESSION_REFRESH_WINDOW_MS`）滑动续期 DB+cookie
- **通用 UI 组件**：`src/components/common/`：pressable.tsx（`Pressable` active scale 0.97 + 原生 Haptics light + tap-highlight-none）、states.tsx（ListSkeleton/EmptyState/ErrorState，注意 ErrorState props 是 title/onRetry）、pull-to-refresh.tsx（触摸下拉阻尼刷新）
- **使用指南**：`src/components/help/help-sheet.tsx`（BottomSheet full 图文指南，六章节静态 SECTIONS 数据 + 顶部目录锚点 scrollTo 平滑定位，未登录可看）；入口=home-app 顶栏（未登录问号圆钮/登录态头像菜单「❓ 使用指南」）+ me-panel「使用指南」卡片（登录/未登录两态，prop `onOpenHelp`）；文档版 `Docs/用户使用指南.md`；参赛文档 `Docs/飞猪AI旅行创新大赛参赛说明.md`（截图在 `Docs/screenshots/`）
- **预置测试数据**：6 个测试账号（traveler_chen/hiker_wang/photo_liu/foodie_zhao/backpack_sun/citywalk_zhou，密码均 `Test1234`）+ 6 攻略 + 5 旅行（已结束/明天/未来/满员各状态）+ 群聊/点赞/评论/评价/AA 账单/通知（清单与断言见 `Docs/测试报告.md`）；guides.like_count/comment_count 冗余计数与实际行数一致；西湖已结束旅行关联演示攻略 2 好评 → score=20、演示账号 points=20
- **个人中心（me-panel）**：头像上传（`POST /api/me/avatar` multipart ≤5MB，前端 Canvas 压 256² JPEG；`avatar-service.ts` 用 coze-coding-dev-sdk `S3Storage`（**导出名不是 StorageClient**）上传 `avatars/<uid>_<uuid>.<ext>`，users 存 `avatar_key`+30 天签名 URL，`/api/auth/me` 续期时刷新 URL）；资料编辑 `PATCH /api/me/profile`（`profile-sheet.tsx`，nickname 1-24/bio ≤140/gender male|female|secret/region ≤32）；收藏卡片 💗 即取消；攻略行编辑（`edit-guide-sheet.tsx` → `PATCH /api/me/guides/:id` 含 is_public）+删除；退出登录红色常驻；me-panel 收 `onUserChanged` 回传资料/头像更新（home-app.tsx 调 useUser setUser）
- **站内通知**：`notifications` 表（user_id/type/title/body/link/actor_id/actor_name/read_at；索引 user_id、(user_id,read_at)）；`src/server/notifications-repo.ts`（notify/list/unreadCount/markNotificationsRead(userId,id?) 单条+全部两用法/remove）；**type 含 `trip_join/trip_dissolved/guide_review/guide_comment/admin`**（admin=后台全局广播 📢，前端 emoji 映射须覆盖）；**触发点**：trips-repo.joinTrip（`trip_join`→发起人）、leaveTrip creator 解散（`trip_dissolved`→全体参与者）、reviews-repo.submitReview（`guide_review`→攻略作者）、guide-social-repo.addComment（`guide_comment`→攻略作者/被回复者）、admin broadcast（`admin`→全部 active 用户，分批 200）；前端消息 Tab 双子页签（messages-panel + `src/components/notify/notifications-panel.tsx`：类型 emoji/未读点/点击已读+link 跳转（`?poi&trip` 或 `?guide`）/单条删除/全部已读）；**未读共存**：unread-store 扩展 notifyUnread（refreshUnread 并发拉 my trips + unread-count，消息 Tab 角标=群聊+通知之和，子页签各自角标）
- **账号禁用**：`users.status='active'|'disabled'`；admin PATCH `/admin/api/users/:id` 禁用时 `setUserStatusAdmin` 删除该用户全部 auth_sessions；`auth.createSession` 前置校验 disabled 抛 `AccountDisabledError`（密码登录 catch 返回 403 ACCOUNT_DISABLED）；`getUserByToken` 见 disabled 删会话当未登录（在线立即掉线）；广播只投 active 用户
- **攻略审核**：`guides.status='active'|'removed'`（与 is_public 私密独立的两个维度）；admin PATCH `/admin/api/guides/:id` `{status?,is_public?}`；广场/点详情列表过滤 status=active；getGuide 对 removed 仅作者可见（他人 404）；admin 删除评论 `/admin/api/comments/:id` 顶层级联删回复并按实际行数重算 comment_count（不要用 RPC 自减，会因并发/残留失真）
- **地图总览**：首页地图右下竖向按钮组薄荷「🗺 地图总览」→ `src/components/map/map-overview.tsx`（全屏 z-[600]，打开时 BottomNav 隐藏）；数据 `GET /api/pois/overview?city&tab&lat&lng`（**只读 DB 不触发飞猪闭环**，limit 300、坐标非空、合并 source=custom，带 distance）；自定义点 marker 珊瑚色 #F26B5E + 📍（map-view pinHtml 与 MapCanvas 均按 source/category_tab=custom 区分）；点 marker 弹底部卡 → onOpenPoi 复用 poi-detail-sheet
- **行程日历**：`src/components/trip/trip-calendar.tsx`（月格打点：实心薄荷=发起、描边=参加、过去置灰、当天行程列表）；trips-panel 顶部「列表/日历」分段切换 + 列表视图「即将出发」倒计时卡（upcoming 中 depart_date 最近一条）；`GET /api/me/trips?from=YYYY-MM-DD&to=YYYY-MM-DD` 字符串日期区间过滤（单传亦可，格式非法 400 BAD_DATE），日历按月 fetchMyTrips({from,to})
- **攻略社区**：guides 加 `is_public/like_count/comment_count`（默认 true/0/0）；`guide-social-repo.ts`（likeGuide 唯一约束防重、插入/删除行成功才 ±1；addComment 两层 parent_id 须顶层、顶层删除级联删回复、计数联动）；广场 `GET /api/guides/recommended?sort=score|likes|latest`（仅公开 + viewerId 带 liked）；详情/点详情列表过滤 is_public（私密仅作者 404 兜底）；点赞 `POST/DELETE /api/guides/:id/like`；评论 `GET/POST /api/guides/:id/comments`、`DELETE /api/guides/comments/:id`（评论作者或攻略作者 403 FORBIDDEN）；编辑 `PATCH /api/me/guides/:id`（仅作者 404）；前端 guide-detail-view 互动栏（❤️/💬/分享）+ 评论区 + pendingActionRef（未登录点互动→onRequireLogin→登录成功续做）+ 作者编辑；guides-panel 排序三键切换（切换重置分页重拉）；guide-sheet 保存带 PublicToggle（is_public 默认开）
- **旅行分享与海报**：分享链接双形态 `?poi=&trip=`（`buildTripShareUrl`）与 `?guide=`（guide-detail-view 头部分享，`copyText`）；home-app.tsx 落地解析支持 `?guide=` 开 guide-detail-view（登录后 restorePendingAction 恢复分享目标）；海报 `src/lib/share-poster.ts`（`downloadTripPoster(info)`：Canvas 750×1100 PNG 直接下载，trip-created-dialog「保存海报」接入）；TripRow（poi-detail-sheet）与 trip-card 均有分享按钮（复制链接，trip-card 含海报选项）。**📜 攻略长图导出** `src/lib/guide-poster.ts`（`downloadGuidePoster(info)`：纯 Canvas 渲染 750px 宽品牌长图 PNG，measure-then-draw 两遍布局，token 级换行（CJK 逐字 / 非 CJK 连续串原子化防 ¥300·URL 被拆），薄荷渐变页头+白卡分节（h2 强调条 / h3 / li 项目符号 / p / hr）+页脚分享链接 `/?guide=`；**不用 html2canvas——其无法解析 Tailwind4 oklch 颜色**；guide-detail-view 头部「导出长图」图标按钮 ImageDown，exportingImg 态 Loader2）；**📅 旅行日历文件** `src/lib/trip-calendar.ts`（`downloadTripIcs(info)`：纯客户端 Blob 生成 RFC5545 .ics，UTC 时间戳 Z / 全天 VALUE=DATE，文本转义（\\ \; \, \n）+ 73 字节折行单空格续行，VALARM DISPLAY 定时 -PT2H / 全天 -P1D，CRLF；SUMMARY=约伴：{poiName}、LOCATION=集合点、DESCRIPTION=行程信息、URL=分享链接；trip-card 分享菜单「添加到日历（.ics 提醒）」CalendarPlus）。**微信分享三层体系**：①og 图文卡片——`src/server/share-meta.ts` 按查询参数组装 og:title/description/image（爬虫不执行 JS，唯一决定微信卡片形态），根 `page.tsx` 是服务端入口（`generateMetadata` + 渲染 client 组件 `home-app.tsx`），兜底图 `public/og-default.png`（1200×630）；②分享动作——`share.ts shareLink()`（navigator.share 优先 → 复制降级，**复制内容=`${text}\n${url}` 完整分享文案**），`shareResultToast` 按 `isWeChatBrowser()` 区分引导文案（微信内提示右上角转发），`applyShareTitle` 打开详情期间页面标题改为「名称 · AI旅行」；**分享文案两端对齐：第一字段恒为地点名**——旅行=`{poiName} · {日期}出发 · {人数} · 集合：{集合点}`，攻略=`{poi_name 兜底'自定义攻略'} · {天数} 天行程 · 评分 {score} · {like_count} 人点赞`（guide-detail-view onShare 与 share-meta guide 兜底描述一致，**不展示「AI生成攻略」来源标识**；plainExcerpt 已剥离 `#` 等 markdown 符号，纯符号内容返回 null 走兜底）；③群聊分享卡片——`src/lib/chat-cards.ts`（`__card__:'travel-share'`，kind trip/guide，title/desc/image/url 截断 ≤500）存 chat_messages.content，chat-room `parseChatCard` 渲染：**kind=trip/guide 统一图文卡片气泡（缩略图+标题+简介，无图时渐变占位 emoji 分别 🧭/📖，底部分别「查看旅行/攻略详情」）；旅行标题=`约伴：{poiName}` desc=`日期出发 · 人数 · 集合点`，攻略标题=`攻略：{poi_name 兜底'自定义攻略'}` desc=`{攻略标题} · X 天 · 预算 ¥X`（按值拼装可缺省）**（点击 onOpenCard 打开详情，未传回调兜底跳 `/${card.url}`；操作菜单复制均为完整分享链接）；发送入口=TripRow「发群聊」（joined，直发本群）、trip-card 分享展开「发群聊·图文卡片」、guide-detail-view「发群聊」→ `share-to-chat-sheet.tsx`（选择我参与的群）；ChatView/poi-detail-sheet 的 ChatRoom 均已接 onOpenCard（trip→详情+高亮，guide→guide-detail-view）
- **登录（默认：用户名密码；支付宝/短信/微信入口隐藏保留代码，开关可恢复）**：
  - **功能开关（`src/server/feature-flags.ts`）**：`alipayLoginEnabled()`（env `ALIPAY_LOGIN_ENABLED`，默认 false 隐藏支付宝登录入口）与 `realnameRequired()`（env `REALNAME_REQUIRED`，默认 false 发起/参加旅行不要求实名）；`/api/auth/config` 下发 `alipay_login_enabled`/`realname_required` 字段，前端经共享 Hook `src/hooks/use-auth-config.ts`（模块级缓存+请求去重）按开关渲染隐藏入口；开关置 true 即恢复全部功能（代码完整保留）。
  - **支付宝 OAuth（本轮入口隐藏，代码保留）**：登录面板支付宝大按钮仅在 `alipay_login_enabled=true` 时渲染 → `/api/auth/alipay/authorize`（state cookie 防 CSRF）→ 支付宝授权页 → `/api/auth/alipay/callback`（auth_code 换 token → 拉取用户信息 → 自动创建/关联，openid `alipay:<user_id>`）。`src/server/alipay-service.ts`：网关 openapi.alipay.com/gateway.do，RSA2 签名（createSign RSA-SHA256、签名串 key 字典序、私钥 PKCS8 PEM 归一化），响应键 method.replace('.','_')+'_response'；五件套（AppID/应用私钥/支付宝公钥/授权回调/认证回调）存 app_settings 后台配置；`isAlipayMock(cfg)` = `ALIPAY_MOCK` 显式指定或非生产未配置完整；未配置时前端按钮禁用「即将开放」。
  - **用户名密码（默认）**：注册 `POST /api/auth/register`（用户名 `^[a-zA-Z][a-zA-Z0-9_]{3,19}$` 唯一 409 USERNAME_TAKEN、密码 8-64 位含字母+数字 400 WEAK_PASSWORD、**昵称选填（注册页已移除该输入，默认取用户名）**、**协议双布尔 agree_terms+agree_disclaimer 均须 true 400 TERMS_NOT_AGREED**，openid `user:<username>`，注册即登录）→ 登录 `POST /api/auth/password-login`（401 BAD_CREDENTIALS；**限流**：进程内 Map key=`username|IP` 10min 5 次 → 429 RATE_LIMITED；**协议校验优先于凭据校验**）→ 改密 `POST /api/auth/password/change`（400 BAD_OLD_PASSWORD）。`src/server/password.ts`：scrypt 哈希 `scrypt$<salt hex>$<hash hex>`（salt 16B/hash 64B 共 169 字符，字段 varchar(256)）、timingSafeEqual 比对。
  - **演示模式（一键体验）**：`src/server/demo-service.ts`（`DEMO_OPENID='dev:demo:main'`/`DEMO_DEV_KEY='demo:main'`/`DEMO_NICKNAME='演示用户'`、`isDemoOpenid()`；`ensureDemoUser()` 复用 dev-login 体系 upsertDevUser；`seedDemoData()` 幂等种子=无 guides 插 2 条公开 AI 攻略（灵隐+西湖完整 markdown）、无 trips 插 1 个 7 天后出发旅行（集合点=游玩点正门、预算 500、creator_name 快照必填）+参与者+2 条群聊欢迎消息；`resetDemoData()` 删 trips/guides/notifications/favorites（子表级联）后重种子）→ `POST /api/auth/demo-login`（**进程内互斥 seedOnce + insert 23505 容错防并发重复种子**；403 ACCOUNT_DISABLED）→ `/api/auth/me` 返回 `is_demo: isDemoOpenid(openid)`；前端 login-sheet `DemoEntryButton`（main 模式置顶珊瑚渐变）、me-panel 昵称旁「演示账号」徽章；后台 `POST /admin/api/demo/reset`（requireAdmin）+ settings 页顶部「演示模式」卡片一键重置。
  - **隐藏但保留**：短信验证码（`POST /api/auth/sms/send|verify`，阿里云 dypnsapi POP HMAC-SHA1，`src/server/sms-service.ts`，四件套 app_settings，mock 降级返回 dev_code）与微信授权（`src/server/wechat.ts`）代码完整保留，`/api/auth/config` 的 `sms_login`/`wechat_enabled` 开关置 true 即恢复入口（当前均为 false）。
  - **保留 `SIMULATE_LOGIN` 模拟登录**（`POST /api/auth/dev-login`，dev_key `^[a-zA-Z0-9:_-]{8,64}$` + nickname 必填，openid 前缀 `dev:`）。会话 cookie `qw_session`（token sha256，30 天）
- **协议勾选与同意记录（合规）**：注册/密码登录 body 须 `agree_terms:true`+`agree_disclaimer:true`，支付宝 authorize 须 `?agreed=1`，否则 400 `TERMS_NOT_AGREED`（dev-login 例外，开发工具不强制）。协议全文内置 `src/lib/agreement.ts`（**AGREEMENT_VERSION=`v1-2026-10-23`**，TERMS/DISCLAIMER 两份）；前端组件 `src/components/legal/legal-doc-sheet.tsx`（全文弹窗）+ login-sheet 内 AgreementChecks **单勾选**（一个 checkbox 同时置 terms/disclaimer 两布尔，两份文档链接并列可弹窗，默认不勾）。users 存 `agreement_version`+`agreed_at`：注册时直接写入，登录/alipay callback 时 `recordAgreement()`（版本不一致才更新视为重新同意，`src/server/agreement.ts`）；个人中心「协议与免责」卡片展示版本+时间+查看全文
- **发起/参加旅行安全提醒确认**：表单校验通过 → `src/components/legal/safety-confirm-sheet.tsx` 弹窗（防诈骗/人身财产安全/免责声明+协议链接，必须点「我已知晓并同意」才继续，取消中断，每次都确认不记忆）→ 提交带 `confirmed_safety:true`；后端 trips/join 两路由校验，未确认 400 `SAFETY_NOT_CONFIRMED`（校验顺序：实名 403【本轮开关关闭跳过】→ 安全确认 400 → 手机号绑定）
- **支付宝实名认证（本轮暂时关闭，代码保留；`realnameRequired()` 开关控制）**：`realname_required=false`（默认）时发起/加入旅行**不校验实名**（两路由与 trips-repo createTrip/joinTrip 的拦截均被开关跳过，不再返回 403 REALNAME_REQUIRED），前端不弹 RealnameSheet 引导（create/join sheet 预检与「去实名认证」按钮、me-panel/my-backpack 实名卡片、旅行详情「已实名」徽章均按 `useAuthConfig().realname_required` 门控隐藏）。开关恢复后：`POST /api/realname/start`（姓名+18 位身份证格式校验；mock → `{mode:'mock'}` 前端续调 `/api/realname/mock` 直接标记实名 `real_name_mock=true`；真实 → `{mode:'alipay',certify_url}` 跳支付宝认证页；生产未配置 503 ALIPAY_NOT_CONFIGURED）→ 回调 `/api/realname/complete` 查询结果标记。users 存 real_name_verified/real_name（输出脱敏「张*」）/real_name_cert_no（仅服务端）/real_name_mock/real_name_verified_at。**恢复后拦截顺序：实名（403 REALNAME_REQUIRED）→ 手机号绑定 → 业务校验**（trips-repo createTrip/joinTrip 开头 + 两路由前置，避免先绑手机再被拦截）
- **管理后台**：`/admin`；「一键免密登录」（`POST /admin/api/auth/dev-login`）仅在 `SIMULATE_LOGIN` 未显式关闭且非生产时可用（`docker-compose.yml` 已强制 `SIMULATE_LOGIN=false`）；账号密码登录（scrypt，初始密码取 `ADMIN_PASSWORD`，未配置时首次初始化生成随机密码并仅在服务端日志打印一次，无默认弱口令）；cookie `qw_admin_session`（7 天）；`src/middleware.ts` 路由级保护 + Route Handler 内 `requireAdmin` 二次校验；演示数据重置 `POST /admin/api/demo/reset`（settings 页顶部卡片）
- **地图**：高德 JS API 2.0（macaron 样式），坐标系 GCJ-02；浏览器 GPS 必须 `wgs84ToGcj02` 转换（`src/lib/coord-transform.ts`，**注意参数顺序 lng 在前**）；标记为分类 emoji 胶囊 pin + 人数角标，当前位置脉冲圆点；未配置高德 Key 地图优雅降级
- **数据库**：Supabase（drizzle schema，`coze-coding-ai db upgrade` 推送）；后端统一 service-role 客户端（`src/storage/database/supabase-client.ts`）绕过 RLS，前端不直连
- **系统配置**：`app_settings` 表持久化高德三类 Key + 推荐源 Key（`flyai_api_key`）+ 百炼 Key/模型（`bailian_api_key`/`bailian_model`）+ 支付宝五件套（`alipay_app_id/alipay_private_key/alipay_public_key/alipay_oauth_redirect/alipay_cert_redirect`）+ 阿里云短信四件套（`alisms_access_key_id/alisms_access_key_secret/alisms_sign_name/alisms_template_code`，初始 AK 已入库）；读取层 `src/server/settings-repo.ts`（30s 内存缓存，`getAlipayConfig()`/`getAlismsConfig()`）；后台 settings 页含百炼配置卡片（Key/模型 + `POST /admin/api/settings/bailian-test` 连通性测试）、支付宝配置卡片（login_ready/real_ready 状态）与短信连通性测试（`POST /admin/api/settings/sms-test`，ReturnVerifyCode 模式）

## 飞猪 MCP 对接（`src/server/flyai-service.ts`，已实测打通）

- **端点**：`https://flyai.open.fliggy.com/mcp`（`FLYAI_MCP_URL` 可覆盖），JSON-RPC 2.0，直连 `tools/call`（无 initialize 握手），超时 120s，进程内 TTL 缓存 10min（上限 200 条）
- **Key 读取**：`getFlyaiApiKey()` = app_settings `flyai_api_key` 优先 → env `FLYAI_API_KEY` 兜底；严禁下发浏览器
- **认证（对齐官方 CLI @fly-ai/flyai-cli 1.0.16，逐项验证通过）**：
  - `Authorization: Bearer <apiKey>`（归一化 trim + 确保 Bearer 前缀）
  - 签名头：`x-flyai-sign-ver=7`、`x-flyai-sign-alg=hmac-sha256`、`x-flyai-ts`(毫秒)、`x-flyai-nonce`(16B hex)、`x-flyai-sign`
  - 签名字符串：`POST\n/mcp\n<ts>\n<nonce>\nsha256hex(body)\nsha256hex(authorization)`，**HMAC key = 签名密钥**（env `FLYAI_SIGN_SECRET`，默认与官方 CLI 内置值一致），输出 base64url；sha256 一律 hex
  - `x-ttid: ai2c(sk.clawhub)`；`User-Agent: flyai-cli/1.0.6 (Node.js …; linux x64)`
  - `x-ff-ctx`：机器/指纹 JSON → gzip → AES-256-GCM（key=sha256(signSecret) 原始 32B，iv=12B 随机）→ `[0x01]+iv+ct+tag` → base64
- **工具（下划线命名，camelCase 参数）**：`search_poi`（cityName 必填 / keyword / category 英文枚举 / poiLevel 1-5）、`fliggy_fast_search`（query，itemList[].info，pk=poi_<id>）、`fliggy_ai_search`（query → markdown 攻略）
- **错误约定**：401/403 或 rpc -32601 → 工具未授权；对外路由统一脱敏（「暂时不可用，请稍后重试」），细节留 `console.error`
- **坐标**：飞猪返回经纬度接近 WGS84，**入库前必须 wgs84ToGcj02**（`pois-repo.upsertFlyaiPois` 统一处理）

## 技术栈

- Framework: Next.js 16 (App Router) / React 19 / TypeScript 5 (strict)
- UI: shadcn/ui + Tailwind CSS 4；字体 next/font Noto Sans SC（CN 镜像）
- 地图: 高德 JS API 2.0（@amap/amap-jsapi-loader），GCJ-02
- 数据: @supabase/supabase-js + drizzle-orm（仅 schema 推送）
- AI: 阿里云百炼 DashScope OpenAI 兼容端点（通义千问攻略生成，服务端 fetch）+ 飞猪 flyai MCP（POI/兜底攻略）
- 包管理: **仅 pnpm**

## 常用命令

```bash
pnpm run dev / pnpm run build / pnpm run start   # 由 .coze 调度
pnpm ts-check && pnpm lint                        # 静态检查
coze-coding-ai db upgrade                         # 推送 schema（drizzle-kit push）
```

**db upgrade 陷阱**：`drizzle-kit push` 遇到「created or renamed」交互式询问时在非交互环境会静默跳过。整表重设计时先手动 `drop table` 旧表再推送；推送后执行 `select pg_notify('pgrst','reload schema')` 刷新 PostgREST 缓存。

## 目录结构（业务相关）

```
src/
├── app/
│   ├── page.tsx                    # 服务端入口：generateMetadata 按 ?poi&trip=/?guide= 产出微信 og 卡片，渲染 HomeApp
│   ├── home-app.tsx                # 客户端主应用（定位/搜索/地图/抽屉 tabs/详情/攻略/旅行/登录/小背包编排）
│   ├── layout.tsx                  # AI旅行品牌 metadata、字体、viewport
│   ├── api/
│   │   ├── pois/route.ts                 # GET 附近游玩点（lat/lng/city/tab；触发闭环拉取入库）
│   │   ├── pois/[id]/route.ts            # GET 详情 + trips + guides（含 joined/is_creator）
│   │   ├── pois/[id]/favorite/route.ts   # POST/DELETE 收藏（需登录，POST 幂等）
│   │   ├── pois/[id]/narrate/route.ts    # POST 拍照 AI 讲解（需登录；qwen3-vl-plus 识别实景→史实/传说/贴士）
│   │   ├── pois/[id]/narrate/ask/route.ts # POST 拍照讲解现场追问（需登录；基于讲解上下文连续问答）
│   │   ├── pois/custom/route.ts          # POST 创建自定义旅行地（需登录；source=custom；无坐标地理编码补全）
│   │   ├── pois/decide/route.ts          # POST 去哪玩决策助手（匿名；2-4 候选百炼对比推荐 markdown）
│   │   ├── pois/overview/route.ts        # GET 地图总览（只读 DB 不触发闭环；城市+tab；limit 300；含 custom 与距离）
│   │   ├── pois/[id]/trips/route.ts      # POST 发起旅行（需登录+手机号，creator 自动参与）
│   │   ├── trips/[id]/join/route.ts      # POST 参加（需登录，幂等，满员 409 TRIP_FULL）
│   │   ├── trips/[id]/comments/route.ts  # GET/POST 留言（仅参与者，否则 403 NOT_PARTICIPANT）
│   │   ├── trips/[id]/chat/messages/route.ts  # GET（分页 before_id/增量 after_id，仅参与者）/POST 发言
│   │   ├── trips/[id]/chat/ask-ai/route.ts    # POST 群聊 AI 助手提问（仅参与者；百炼上下文问答，提问+回复入库）
│   │   ├── trips/[id]/chat/summarize/route.ts # POST 群聊 AI 总结（仅参与者；最近 100 条 → 📋 群聊小结入库）
│   │   ├── trips/[id]/chat/messages/[messageId]/route.ts  # DELETE 删除消息（本人/发起人，403 FORBIDDEN）
│   │   ├── trips/[id]/chat/read/route.ts      # POST 标记已读（刷新 last_read_at）
│   │   ├── trips/[id]/tools/_shared.ts         # requireTripParticipant 统一鉴权 + buildBill 组装
│   │   ├── trips/[id]/tools/expenses/route.ts  # GET 账单/POST 加费用（all|custom，付款人须参与者）/DELETE ?expense_id
│   │   ├── trips/[id]/tools/checklist/route.ts # GET 首次自动模板/POST 自定义项/PATCH 共享勾选/DELETE（模板项不可删）
│   │   ├── trips/[id]/tools/checklist/ai/route.ts # POST AI 智能清单（百炼按目的地/季节/天数生成，去重入库）
│   │   ├── trips/[id]/tools/budget/route.ts    # GET/PATCH 预算与实际花费（整数元）
│   │   ├── trips/[id]/tools/fairness/route.ts  # GET 公平会合点（仅参与者；各成员到集合点耗时比较）
│   │   ├── trips/[id]/departure/route.ts       # PATCH 设置/清空我的出发点（仅参与者；公平会合用）
│   │   ├── trips/[id]/memory/route.ts          # GET 读取已保存 / POST 生成 / PUT 保存旅行回忆录（trip_memories；仅参与者+行程结束后）
│   │   ├── cron/trip-reminders/route.ts        # GET 明天出发行程提醒扫描（CRON_SECRET 可选；me/trips 惰性兜底）
│   │   ├── guides/route.ts               # POST 保存攻略（需登录）
│   │   ├── guides/recommended/route.ts   # GET 公开攻略广场（分页+sort=score|likes|latest，仅 is_public，带 liked）
│   │   ├── guides/generate/route.ts      # POST AI 生成攻略（poi_id/travel_date/days/budget；匿名可用）
│   │   ├── guides/generate-stream/route.ts # POST AI 攻略流式生成（SSE delta/done/error；百炼流式优先/飞猪整段回退）
│   │   ├── guides/revise/route.ts        # POST 攻略对话式修改（匿名；markdown+instruction → 完整新 markdown）
│   │   ├── guides/from-image/route.ts    # POST 截图变行程（需登录；qwen3-vl-plus 识别 → 结构化模板 JSON）
│   │   ├── guides/generate-plans/route.ts # POST 三方案对比生成（匿名；省钱/舒适/享受+对比+推荐，仅百炼）
│   │   ├── guides/outline/route.ts       # POST 大纲先行（匿名；每日骨架，确认后再展开全文）
│   │   ├── guides/from-inspiration/route.ts # POST 灵感图变主题攻略（需登录；审美解构→匹配游玩点→主题攻略）
│   │   ├── guides/replan/route.ts        # POST 行程应急重排（匿名；突发状况→重排剩余行程 markdown+调整说明）
│   │   ├── guides/story-walk/route.ts    # POST 城市主题故事漫游（匿名；城市真实 POI→一条主题线串起故事漫游）
│   │   ├── guides/from-favorites/route.ts # POST 收藏夹一键成行（需登录；收藏点地理顺路串多日行程）
│   │   ├── guides/plan-chat/route.ts     # POST AI 旅行管家对话规划（需登录；多轮对话收敛出行参数→PlanSpec）
│   │   ├── guides/[id]/checkup/route.ts  # POST AI 攻略体检（需登录；score/issues/suggestions）
│   │   ├── guides/[id]/route.ts          # GET 攻略详情（含 is_public/like_count/comment_count/liked；私密仅作者）
│   │   ├── guides/[id]/like/route.ts     # POST/DELETE 攻略点赞（幂等，唯一约束防重）
│   │   ├── guides/[id]/comments/route.ts # GET 评论列表（公开）/POST 评论或回复（parent_id 须顶层）
│   │   ├── guides/comments/[id]/route.ts # DELETE 删除评论（评论作者或攻略作者，403 FORBIDDEN；顶层级联删回复）
│   │   ├── notifications/route.ts        # GET 站内通知列表（分页，最新优先）
│   │   ├── notifications/unread-count/route.ts  # GET 未读通知数
│   │   ├── notifications/read/route.ts   # POST 标记已读（{id} 单条 / {all:true} 全部）
│   │   ├── notifications/[id]/route.ts   # DELETE 删除单条通知（仅本人）
│   │   ├── me/trips/route.ts             # GET 我的行程（支持 from/to=YYYY-MM-DD 日期筛选，行程日历按月拉取）
│   │   ├── me/trips/[tripId]/route.ts    # PATCH 关联攻略（仅发起人，linkTripGuide）/ DELETE 取消报名（发起人=解散，0 人级联删）
│   │   ├── me/favorites/route.ts         # GET 我的收藏
│   │   ├── me/guides/route.ts            # GET 我的攻略
│   │   ├── me/guides/[id]/route.ts       # PATCH 编辑我的攻略（含 is_public，标题/内容变化自动快照）/ DELETE 删除
│   │   ├── me/guides/[id]/revise/route.ts # POST AI 修改已保存攻略（仅作者；改前快照 guide_versions）
│   │   ├── me/guides/[id]/versions/route.ts # GET 历史版本列表（仅作者，最新在前≤20）
│   │   ├── me/guides/[id]/versions/restore/route.ts # POST 一键回退（仅作者；回退前再备份当前版）
│   │   ├── me/avatar/route.ts            # POST 上传头像（multipart，对象存储，30 天签名 URL）
│   │   ├── me/profile/route.ts           # PATCH 修改资料（nickname/bio/gender/region）
│   │   ├── search/poi/route.ts           # GET 高德 POI 搜索定位代理（公开，未配置 configured:false）
│   │   ├── search/gather-around/route.ts # GET 集合点周边推荐（lat/lng/radius；地铁/公交/地标/停车场配额聚合，GCJ-02，公开）
│   │   ├── map/config/route.ts           # GET 高德 JS Key 下发（公开）
│   │   ├── trips/[id]/review/route.ts    # POST 攻略评价（仅参与者+行程结束后，可改评）
│   │   ├── flyai/{config,poi,keyword}/   # 飞猪 MCP 调试代理（界面不引用）
│   │   └── auth/（config / demo-login / dev-login / sms/send / sms/verify / wechat / wechat/callback / me / logout）
│   └── admin/                      # ===== 管理后台 =====
│       ├── admin-shell.tsx               # 外壳（侧边栏：概览/游玩点/攻略/评论/旅行/用户/全局通知/系统配置）
│       ├── admin-client.ts               # adminGet/adminSend + 后台 TS 类型
│       ├── page.tsx                      # 数据概览（指标卡 + 近7天趋势 SVG 条形图）
│       ├── pois/page.tsx                 # 游玩点管理（搜索/tab 筛选/分页/删除/按城市+tab 手动拉取）
│       ├── guides/page.tsx               # 攻略管理（公开/私密、正常/下架筛选，下架/恢复/转公开私密/删除）
│       ├── comments/page.tsx             # 评论管理（搜索/分页/删除违规评论）
│       ├── broadcast/page.tsx            # 全局通知广播（标题/正文/链接 → 全部 active 用户 type=admin）
│       ├── trips/page.tsx                # 旅行管理（列表/参与者抽屉/移除成员/删除旅行）
│       ├── users/page.tsx                # 用户管理（列表/搜索/状态筛选，头像/积分/等级/注册时间/禁用启用）
│       ├── settings/page.tsx             # 推荐源 Key + 高德 Key 配置（脱敏）+ 连通性测试 + 改密
│       └── api/
│           ├── auth/{login,logout,me,dev-login,config}/
│           ├── stats/route.ts、stats/overview/route.ts（扩展指标+7天趋势）
│           ├── pois/route.ts、pois/[id]/route.ts、pois/refresh/route.ts
│           ├── guides/route.ts、guides/[id]/route.ts（GET/DELETE + PATCH status/is_public）
│           ├── comments/route.ts、comments/[id]/route.ts（评论分页/删除级联）
│           ├── notifications/broadcast/route.ts（POST 广播）
│           ├── trips/route.ts、trips/[id]/route.ts、trips/[id]/participants/route.ts、trips/participants/[id]/route.ts
│           ├── users/route.ts、users/[id]/route.ts（PATCH status 禁用/启用+删会话）
│           ├── settings/route.ts（GET 脱敏视图含 flyai/bailian.api_key_configured / PUT 空字段不改）、settings/bailian-test/route.ts（百炼连通性测试）
│           ├── settings/password/route.ts
│           └── amap/{poi,geocode}/route.ts
├── components/
│   ├── map/{map-view.tsx,map-canvas.tsx,map-overview.tsx}   # 高德地图（ssr:false；emoji pin/人数角标/脉冲点/飞行目标）+ 全屏地图总览（全城市 marker/自定义珊瑚 pin/弹卡）
│   ├── poi/{poi-card.tsx,poi-list.tsx,poi-detail-sheet.tsx,custom-place-sheet.tsx,decide-sheet.tsx,photo-narrate-sheet.tsx}  # 卡片/列表（首位自定义入口+决策助手横幅）/详情（autoOpenCreateSignal 自动拉起发起表单、custom 占位徽章、CTA「讲解」按钮）/自定义地点面板（搜索+地图点选+手输，ssr:false）/去哪玩决策面板（候选多选+条件+AI 对比结果）/拍照 AI 讲解面板（上传实景→qwen3-vl-plus 讲解+现场连续追问对话线程）
│   ├── guide/{guide-sheet.tsx（自己写模板点选 chips）,markdown.tsx,guide-detail-view.tsx（autoEdit prop 自动开编辑面板）,guide-plans.tsx,inspiration-sheet.tsx,guide-replan-sheet.tsx,story-walk-sheet.tsx,favorites-to-trip-sheet.tsx,plan-chat-sheet.tsx,guide-shared.tsx}  # AI 攻略对话框（✍️单方案/⚖️三方案/📋大纲先行三模式+出行场景 chips）+ md 渲染 + 全屏攻略阅读页（AI 修改/历史版本/导出长图/行程应急重排）+ 三方案对比面板 + 灵感图变主题攻略面板 + 应急重排面板 + 城市故事漫游面板 + 收藏夹一键成行面板 + AI 旅行管家对话规划面板 + 共享工具（compressImage/PublicToggle，打破 import 环）
│   ├── trip/{create-trip-sheet.tsx（onCreated(trip,created) 回调；点选化表单：日期/想说的话/预算 ChipPicker）,join-trip-sheet.tsx,trip-comments.tsx,gather-point-picker.tsx,trip-card.tsx,trip-calendar.tsx,trip-created-dialog.tsx（自动流式生成 AI 攻略+保存+linkTripGuide 关联+查看/编辑直达）,trip-tools.tsx,trip-memory-sheet.tsx（打开优先展示已保存回忆录/生成/保存覆盖/长图）}  # +集合点选点（游玩点周边推荐卡片+高德搜索+地图点选，AMapLoader 动态 import 防 SSR window 错误）+发起成功分享弹窗+行程卡（我的行程/Tab 复用）+月历视图（打点/当天行程列表）+AA账单/清单/预算/公平会合四 tab 工具箱+行后旅行回忆录面板（生成/保存/长图）
│   ├── chat/{chat-room.tsx,chat-view.tsx}  # 旅行群聊（按天时间线/失败重试/复制删除/成员面板发起人+退群解散/链接表情/乐观更新/轮询/自动已读）+ 全屏群聊页（Tab 入口，onLeftTrip 回调；title 传纯 poi 名由 chat-view 拼「· 旅行群聊」；容器高随 visualViewport 变量 --vvh/--vvt 键盘收缩，data-native-vv 跳过全局 focusin 滚动兜底）
│   ├── tab/{guides-panel.tsx,trips-panel.tsx,messages-panel.tsx,me-panel.tsx}  # 底部 Tab 四个面板（guides 广场排序/我的攻略+AI旅行管家/灵感图/城市故事漫游三横幅；trips 我的行程+已结束回忆录；messages 群聊+通知子页签；me 头像/资料/收藏一键成行/攻略/登出）
│   ├── notify/notifications-panel.tsx      # 通知中心（类型 emoji/未读点/点击已读跳转/单条删除/全部已读）
│   ├── me/{my-backpack-sheet.tsx,profile-sheet.tsx,edit-guide-sheet.tsx}  # 小背包 + 资料编辑 + 攻略编辑
│   ├── layout/bottom-nav.tsx               # 底部 Tab 导航（窄屏显示、常驻挂载+hidden prop 下滑避让、z-2100、未读角标、safe-area）
│   ├── common/{pressable.tsx,states.tsx,pull-to-refresh.tsx,chip-picker.tsx}  # 按压反馈+触感 / 骨架/空/错误三态 / 下拉刷新 / 单多选点选 chips（aria-pressed，multiple+max）
│   ├── native/{capacitor-init.tsx,edge-swipe-back.tsx}  # App 初始化（状态栏/返回键/键盘兜底）+ 边缘右滑返回
│   ├── legal/{legal-doc-sheet.tsx,safety-confirm-sheet.tsx}  # 协议全文弹窗/安全提醒确认弹窗
│   ├── me/my-backpack-sheet.tsx            # 我的小背包（行程/攻略/收藏三 tab；详情页头部保留入口）
│   ├── search/place-search-bar.tsx         # 搜索定位条（高德 POI 防抖候选）
│   ├── auth/login-sheet.tsx                # 登录面板（支付宝大按钮+用户名密码+协议双勾选；模拟登录保留）
│   ├── user/user-avatar.tsx
│   └── ui/bottom-sheet.tsx                 # 移动端底部抽屉（自定义 transform 动画 + 历史层 + 抓手下拉）
├── hooks/{use-geolocation.ts,use-user.ts,use-history-layer.ts,unread-store.ts,use-auth-config.ts}  # use-auth-config=开关配置共享 Hook（模块级缓存）；use-history-layer=历史层栈（含 Next16 popstate reload 拦截，见开发注意事项）
├── lib/
│   ├── types.ts                      # 前端共享类型（PoiCard/PoiDetail/TripSummary/GuideSummary/GuideSource/ReviewRatingValue/...）
│   ├── level.ts                      # 等级 userLevel(points)、REVIEW_SCORES、CREATE_TRIP_BAN_MS
│   ├── poi-categories.ts             # 分类 tab 定义（9 tab + flyai 中文分类→tab 映射）
│   ├── api.ts                        # 前端 API 封装
│   ├── geo.ts                        # haversineKm(a,b)/formatDistance/formatDateCN/nextSaturday/formatChatDay 按天分日/formatChatClock HH:mm
│   ├── share.ts                      # buildTripShareUrl(?poi=&trip=)/copyText 剪贴板兜底（发起成功邀请链接）
│   ├── guide-tags.ts                 # 出行场景模式定义（6 key emoji+量化硬约束 prompt+hint）与 guideTagPrompts 过滤拼装
│   ├── guide-poster.ts               # downloadGuidePoster：攻略长图 PNG（纯 Canvas，measure-then-draw，token 级换行）
│   ├── trip-calendar.ts              # downloadTripIcs：旅行 .ics 日历文件（RFC5545，VALARM 提醒，纯客户端 Blob）
│   └── coord-transform.ts            # WGS84↔GCJ-02（lng 在前）
└── server/
    ├── flyai-service.ts              # 飞猪 MCP（签名/x-ff-ctx/缓存/规范化；server-only）
    ├── bailian-service.ts            # 阿里云百炼 DashScope（通义千问攻略生成/chatText 通用对话/visionText 多模态 qwen3-vl-plus/连通性测试；server-only）
    ├── sms-service.ts                # 阿里云短信 dypnsapi（POP HMAC-SHA1 签名/防刷/mock 降级/连通性测试）
    ├── reviews-repo.ts               # 攻略评价（submitReview：参与者+行程结束校验→upsert→delta 同步 guides.score+users.points→通知攻略作者）
    ├── notifications-repo.ts           # 站内通知（notify 写入/listNotifications 分页/unreadCount/markNotificationsRead 单条+全部/remove）
    ├── guide-social-repo.ts            # 攻略社交（likeGuide 唯一约束±1/listComments 两层/addComment 联动计数+通知/deleteComment 级联删回复）
    ├── avatar-service.ts               # 头像对象存储（S3Storage 上传 avatars/ key、30 天签名 URL、续期刷新；server-only）
    ├── pois-service.ts               # 闭环编排（城市解析→新鲜度→拉取→入库）
    ├── pois-repo.ts                  # 游玩点 DB（upsert 转 GCJ-02/列表距离/收藏/createCustomPoi 自定义点幂等+地理编码补坐标/matchPoisForInspiration 灵感关键词+城市匹配/listPoisByCity 城市故事漫游取点/findPoiByName 管家目的地匹配；列表/新鲜度/城市逆解析排除 source=custom）
    ├── guides-service.ts             # 攻略提示词优化 + 生成（百炼优先/飞猪回退）+ buildCustomGuideMarkdown + generateGuidePlans 三方案/parsePlansResult + generateOutline 大纲 + reviseGuideMarkdown 对话式修改 + replanGuideMarkdown 应急重排 + generateStoryWalk 城市故事漫游 + generateGuideFromPois 收藏成行 + extractTitle
    ├── guides-repo.ts / trips-repo.ts # 攻略（source/score，评分降序；snapshotGuideVersion/listGuideVersions/restoreGuideVersion 历史版本）/ 旅行+参与者+留言+禁发起校验（含 listMyTrips 含 my_rating/unread_count/leaveTrip；gather 四字段写入与输出；setDeparturePoint 出发点）
    ├── chat-repo.ts                    # 旅行群聊（assertParticipant/listMessages 分页+增量/sendMessage/deleteMessage 本人+发起人/markRead/getUnreadCounts；AI_ASSISTANT_OPENID + is_ai 标记）
    ├── chat-ai-service.ts              # 群聊 AI 旅行助手（ensureAiAssistantUser 系统账号/answerTripQuestion 上下文问答：旅行+游玩点+攻略摘录+最近群聊 → chatText）
    ├── inspiration-service.ts          # 灵感图变主题攻略（visionText 解构氛围 JSON→matchPoisForInspiration 库内匹配→chatText 主题攻略）
    ├── plan-chat-service.ts          # AI 旅行管家对话规划（BUTLER_SYSTEM 多轮收敛出行参数→PlanSpec，resolveDestination 库内匹配/建自定义点；server-only）
    ├── trip-memory-service.ts        # 行后旅行回忆录（聚合旅行/参与者/AA账单/评价计数/群聊原话/攻略→MEMORY_SYSTEM 图文回忆，只基于真实数据；server-only）
    ├── trip-memory-repo.ts           # 回忆录持久化（trip_memories 表 trip_id 唯一：getTripMemory 读取 / saveTripMemory upsert 覆盖）
    ├── trip-fairness.ts                # 公平会合点（computeTripFairness：各成员出发点→routeDurationSeconds 耗时→公平性 verdict/建议，60s 缓存）
    ├── admin-repo.ts                 # 后台数据访问（统计/列表/删除/参与者；users 含积分禁令）
    ├── settings-repo.ts              # app_settings 读写（SettingKey 含 flyai_api_key/bailian_* 与 alisms_*；getAlismsConfig）
    ├── amap-service.ts               # 高德 Web 服务（POI/地理编码/逆地理 reverseGeocodeCity/recommendGatherPoints 集合点周边推荐：types 顺序请求+200ms 防 QPS 限流、地铁 stationKey 聚合、分组配额交织/routeDurationSeconds 公交优先路线耗时（公平会合））
    ├── auth.ts / users-repo.ts       # 用户会话（sha256 token）/ 微信用户落库+手机号绑定+findOrCreatePhoneUser+adjustUserPoints+refreshBanIfExpired
    ├── admin-auth.ts / admin-auth-edge.ts / admin-api-utils.ts
    ├── login-mode.ts / wechat.ts / feature-flags.ts  # 登录模式 / 微信 / 功能开关（alipayLoginEnabled/realnameRequired）
    └── seed-*.ts（无；演示数据按需自造）
```

## 数据模型

- `pois`：推荐游玩点（`poi_id` 飞猪 id 唯一索引；name/address/city/category(飞猪原始)/category_tab(用户端 tab)/description/lat,lng numeric(10,6) GCJ-02/image/price/price_text/jump_url/poi_level/free/rank/source）
- `guides`：攻略（poi_id FK cascade / user_id FK cascade / title/content markdown/**source ai|custom 默认 ai**/**score int 默认 0**/**is_public bool 默认 true**/**like_count/comment_count int 默认 0**/travel_date/days/budget）
- `guide_reviews`：攻略评价（guide_id FK cascade / trip_id FK cascade / reviewer_id FK cascade / rating good|neutral|bad / created_at+updated_at；唯一索引 guide+trip+reviewer，可改评）
- `guide_likes`：攻略点赞（guide_id FK cascade / user_id FK cascade / created_at；唯一索引 guide+user 防重复）
- `guide_comments`：攻略评论（guide_id FK cascade / user_id FK cascade / **parent_id int null 自引用顶层（两层）** / content ≤500 / created_at；索引 guide_id、guide_id+id）
- `guide_versions`：攻略历史版本（guide_id FK cascade / title varchar(128) / content text / **note varchar(200) 快照来源**（AI 修改：… / 手动编辑 / 回退前自动备份）/ created_at；index guide_id；**append-only**，AI 修改 / 手动编辑 / 回退前自动快照，一键回退）
- `notifications`：站内通知（user_id FK cascade / type trip_join|trip_dissolved|guide_review|guide_comment / title/body/link/actor_id+actor_name 快照 / **read_at null=未读** / created_at；索引 user_id、user_id+read_at）
- `sms_codes`：短信验证码（phone / code 6 位 / mock / attempts ≤5 / created_at / expires_at 5min / consumed_at；index phone+created_at；60s 重发+每日 10 条防刷）
- `trips`：旅行计划（poi_id FK cascade / guide_id FK set null / creator_id FK **set null** / creator_name+creator_contact 快照 NOT NULL / depart_date / max_people / status open|closed / note；**gather_place_name varchar(120)/gather_lat/gather_lng numeric(10,6) GCJ-02/gather_at timestamptz 集合信息必填**；唯一索引 poi+depart_date+creator）
- `trip_participants`：参与者（trip_id FK cascade / user_id FK / name+contact+avatar_url 快照；**last_read_at timestamptz 群聊已读时间**；**depart_place_name varchar(120)/depart_lat/depart_lng numeric(10,6) GCJ-02 公平会合出发点（选填）**；唯一索引 trip+user 保证幂等）
- `chat_messages`：旅行群聊消息（trip_id FK cascade / user_id FK cascade / content varchar(500) / created_at；索引 trip_id、trip_id+id、user_id；群聊复用 trips 实体不建群表）
- `trip_comments`：留言（trip_id FK cascade / user_id FK cascade / content ≤500）
- `favorites`：收藏（user_id FK cascade / poi_id FK cascade；唯一索引 user+poi）
- `users`（openid 唯一——user:用户名/alipay:支付宝/phone:短信/dev:模拟/微信；**username varchar(32) 唯一 null**；**password_hash varchar(256)** scrypt；phone 发起/参加时绑定；**real_name_verified/real_name/real_name_cert_no/real_name_mock/real_name_verified_at** 实名五字段；**points int 默认 0**；**create_trip_banned_until timestamptz null** 禁发起截止；**agreement_version varchar(32)/agreed_at timestamptz** 协议同意记录；**avatar_key text null**（头像对象存储 key，avatar_url 为 30 天签名 URL）；**bio varchar(140)/gender varchar(16)/region varchar(32)** 资料三字段）/ `auth_sessions`（token sha256）/ `admin_sessions` / `app_settings`（key 主键，含 bailian_*、alisms_* 与 alipay_*）均沿用；全表 RLS，仅 service-role 访问

## API 约定（用户端）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/pois?lat&lng&city&tab` | 附近游玩点；城市解析链：city 参数 → 高德逆地理 → 库内最近 POI 城市；闭环自动拉取入库 |
| GET | `/api/pois/:id?lat&lng` | 详情 + trips（日期升序，含 creator_level/guide_score）+ guides（评分降序最新 10，含 source/score） |
| POST | `/api/pois/decide` | 去哪玩决策助手（匿名；poi_ids 2-4 个+days/budget/preference → 百炼对比推荐 markdown；未配置百炼 503 AI_NOT_CONFIGURED） |
| POST | `/api/pois/:id/narrate` | 拍照 AI 讲解（需登录；image dataUrl → qwen3-vl-plus 识别实景 → 史实/传说/观赏贴士 markdown；未配置百炼 503） |
| POST | `/api/pois/:id/narrate/ask` | 拍照讲解现场追问（需登录；question≤300+context 讲解原文≤8000+history≤6 轮 → 基于上下文连续问答，史实/传说区分、≤300 字；未配置百炼 503） |
| POST | `/api/pois/:id/trips` | 发起旅行（401 AUTH_REQUIRED；**400 SAFETY_NOT_CONFIRMED 未确认安全提醒（body 须 confirmed_safety:true）**；**400 GATHER_REQUIRED 集合点/集合时间缺失（gather_place_name/gather_lat/gather_lng/gather_at 必填，fields 逐字段提示）**；首次需 phone 自动绑定；403 TRIP_CREATE_BANNED 禁发起中含 banned_until；可关联 guide_id 须属于该 poi；403 REALNAME_REQUIRED 未实名——本轮 `realname_required=false` 暂时关闭不返回，开关恢复后生效） |
| POST | `/api/trips/:id/join` | 参加（幂等 200 already_joined；**400 SAFETY_NOT_CONFIRMED 未确认安全提醒**；满员 409 TRIP_FULL；403 REALNAME_REQUIRED 未实名——本轮暂时关闭，开关恢复后生效） |
| GET/POST | `/api/trips/:id/comments` | 留言板（仅参与者） |
| GET/POST | `/api/trips/:id/chat/messages` | 旅行群聊：拉取消息（before_id 分页/after_id 增量，仅参与者 403 NOT_PARTICIPANT）/ 发消息（content 1-500，发送即刷新已读） |
| DELETE | `/api/trips/:id/chat/messages/:messageId` | 删除群聊消息（仅参与者；本人可删自己消息，发起人可删任意；403 NOT_PARTICIPANT/FORBIDDEN，404 MSG_NOT_FOUND） |
| POST | `/api/trips/:id/chat/read` | 群聊标记已读（刷新 last_read_at） |
| POST | `/api/trips/:id/chat/ask-ai` | 群聊 AI 旅行助手提问（仅参与者；提问+回复入库，is_ai 标记；未配置百炼 503 AI_NOT_CONFIGURED） |
| POST | `/api/trips/:id/chat/summarize` | 群聊 AI 总结（仅参与者；最近 100 条 → 📋 群聊小结以 AI 助手入库；未配置百炼 503） |
| POST | `/api/trips/:id/tools/checklist/ai` | AI 智能物品清单（仅参与者；百炼按目的地/季节/天数生成 8-14 项去重入库，返回 added；未配置百炼 503） |
| GET | `/api/trips/:id/tools/fairness` | 公平会合点（仅参与者；各成员出发点到集合点公交耗时比较 + 公平性 verdict/建议） |
| PATCH | `/api/trips/:id/departure` | 设置/清空我的出发点（仅参与者；place_name+lat/lng 须同时给或同时清空，公平会合用） |
| POST | `/api/trips/:id/review` | 评价关联攻略（仅参与者+行程结束后；rating good/neutral/bad；可改评差值结算等额联动；400 SELF_REVIEW/GUIDE_NOT_LINKED/TRIP_NOT_FINISHED/ALREADY_REVIEWED） |
| POST | `/api/trips/:id/memory` | 行后旅行回忆录（仅参与者+行程结束后 depart_date<今天；聚合旅行/AA账单/评价计数/群聊原话→图文回忆 {title,markdown,stats}；400 TRIP_NOT_FINISHED；未配置百炼 503） |
| GET | `/api/guides/recommended?page&page_size` | 公开推荐攻略流（评分降序+最新优先，底部 Tab「攻略」） |
| POST | `/api/guides/generate` | AI 生成攻略（匿名可用；tags 出行场景 ≤3 个拼入提示词；百炼优先/飞猪回退，均未配置提示暂未开放） |
| POST | `/api/guides/generate-stream` | AI 攻略流式生成（SSE：delta 逐字增量/done 完整结果/error；匿名可用，客户端断开中止上游） |
| POST | `/api/guides/revise` | 攻略对话式修改（匿名；markdown+instruction → 百炼局部重写完整新 markdown+title） |
| POST | `/api/guides/from-image` | 截图变行程（需登录；图片 dataUrl → qwen3-vl-plus 识别 → 结构化模板；非行程图 400 NOT_TRIP_IMAGE） |
| POST | `/api/guides/generate-plans` | 三方案对比生成（匿名；poi_id/travel_date/days/budget/tags → 省钱·舒适·享受三档+对比+推荐；仅百炼，未配置 503 AI_NOT_CONFIGURED） |
| POST | `/api/guides/outline` | 大纲先行（匿名；同参+note≤300 → 每日骨架 markdown，确认后再 generate-stream 展开；仅百炼） |
| POST | `/api/guides/from-inspiration` | 灵感图变主题攻略（需登录；image dataUrl → qwen3-vl-plus 审美解构 → 库内匹配游玩点 → 主题攻略 markdown） |
| POST | `/api/guides/replan` | 行程应急重排（匿名；markdown+disruption 突发状况+from_day+condition → 重排剩余行程 {title,markdown,changes_summary}；仅百炼，未配置 503） |
| POST | `/api/guides/story-walk` | 城市主题故事漫游（匿名；city+theme+days 1-3 → 该城市真实 POI 一条主题线串起故事漫游 markdown；仅百炼，未配置 503） |
| POST | `/api/guides/from-favorites` | 收藏夹一键成行（需登录；poi_ids 默认全部收藏+days/budget/travel_date/tags → 收藏点地理顺路串多日行程；无收藏 400 NO_FAVORITES；仅百炼） |
| POST | `/api/guides/plan-chat` | AI 旅行管家对话规划（需登录；messages≤20 轮 → 多轮对话收敛出行参数 {reply,ready,spec}；仅百炼，未配置 503） |
| POST | `/api/guides/:id/checkup` | AI 攻略体检（需登录；score 0-100/issues 分级/suggestions，百炼质检） |
| POST | `/api/me/guides/:id/revise` | AI 修改已保存攻略（仅作者；instruction 1-300 → 百炼局部重写，改前自动快照 guide_versions） |
| GET | `/api/me/guides/:id/versions` | 攻略历史版本列表（仅作者；最新在前≤20） |
| POST | `/api/me/guides/:id/versions/restore` | 一键回退历史版本（仅作者；version_id，回退前再备份当前版；VERSION_NOT_FOUND 404） |
| POST | `/api/guides` | 保存攻略（需登录；source ai 需 content / custom 需 template 由服务端拼 markdown；title 缺省自动生成） |
| GET/DELETE | `/api/me/guides[/:id]`、`/api/me/trips[/:tripId]`（含 guide_title/guide_score/creator_name/my_rating/**gather 集合信息/unread_count 群聊未读**）、`/api/me/favorites` | 个人中心 |
| PATCH | `/api/me/trips/:tripId` | 关联攻略到旅行（仅发起人；body `{guide_id}`，攻略须同游玩点+本人作者否则 400 GUIDE_MISMATCH；403 NOT_CREATOR / 404 TRIP_NOT_FOUND）→ `{ linked:true }`；发起成功弹窗自动攻略保存后调用 |
| POST/DELETE | `/api/pois/:id/favorite` | 收藏（幂等） |
| GET | `/api/auth/config`（password_login/alipay/sms_login/wechat 开关）`/api/auth/me`（含 username/实名/points/level/禁令）、`POST /api/auth/register` `/api/auth/password-login` `/api/auth/password/change` `/api/auth/dev-login` `/api/auth/logout`、`GET /api/auth/alipay/authorize|callback` | 登录体系 |
| POST | `/api/realname/start` `/api/realname/mock`；GET `/api/realname/complete` | 实名认证（mock 降级 + 支付宝真实通道） |
| GET | `/api/map/config`、`/api/search/poi` | 地图配置 / 搜索定位代理 |
| GET | `/api/search/gather-around?lat&lng&radius?` | 集合点周边推荐（发起旅行选点；GCJ-02，公开；地铁/公交/地标/停车场配额聚合，distance_m 升序） |

错误统一 4xx JSON `{ error, code?, fields? }`；校验在 Route Handler 内完成。

## 设计规范

视觉与交互规范见根目录 `DESIGN.md`（薄荷青+阳光橙的清新户外风格，AI旅行品牌）。改样式前先读。

## 开发注意事项

- 严格 TS：禁隐式 any/as any；Route Handler 标注 `Request`、`params: Promise<...>`。
- 地图组件依赖 window，必须 `dynamic(..., { ssr: false })`；渲染期不读 navigator/location。
- **SSR 陷阱**：`@amap/amap-jsapi-loader`、Capacitor 插件等包加载即访问 window，**禁止顶层 import**——必须 `dynamic(..., { ssr: false })` 或 `useEffect` 内 `await import()`（gather-point-picker / capacitor-init 均为动态 import 范例）。
- **Next 16 历史层兼容（重要）**：App Router 的 popstate 处理器对「state 缺 `__NA` 的历史条目」会**整页 reload**（本项目 pushState 的层条目均无 `__NA`）。`use-history-layer.ts` 在**模块导入期**注册 popstate 监听（早于 Next Router 的 effect），对 `historyLayer` 条目 `stopImmediatePropagation` 拦截后分发给各层处理器，非层条目放行给 Next。多层栈判定改为「栈顶 layerId ≥ 自身 id ⇒ 自己的条目仍在栈中，忽略」（旧 `===` 判定在 ≥3 层时会误关下层）；主动关闭排队的 back 用 `pendingBack` 标记静默消费孤儿条目（StrictMode 重挂载 / 同批次关 A 开 B 不再误关新层，80ms 延迟规避仍保留兼容）。
- **移动端适配**：全局 `focusin` 监听 320ms 后 `scrollIntoView` 兜底键盘遮挡（Android adjustResize + viewport `interactiveWidget:'resizes-content'`）；安全区用 `--safe-*` 变量与 `.safe-bottom/.safe-top` 工具类；`100dvh` + visualViewport `--vvh` 补偿；iOS 输入框 16px 防缩放。
- 坐标一律 GCJ-02：GPS/飞猪原始坐标入库或上图前必须转换。
- 敏感密钥（推荐源 Key、高德 Web 服务 Key）只存服务端，接口只回脱敏预览。
- 管理后台所有写操作除 middleware 外必须再 `requireAdmin()`。
- **环境变量注入**：平台侧项目环境变量不落盘沙箱，仅在控制面启动预览进程时注入；沙箱内杀进程/git commit/test_run 不触发带新变量重启。当前 Key 已持久化 app_settings，重启不依赖环境变量。
- 演示数据：当前库中保留 ~50 个真实推荐游玩点（杭州等城市）；用户/旅行/攻略等测试数据已清零，可按需用 dev-login 自造（dev_key ≥8 位）。
