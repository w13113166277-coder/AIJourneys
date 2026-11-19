# Capacitor 远程 URL 模式打包指南 · AI旅行

本文档指导如何把「AI旅行」用户端（H5）通过 **Capacitor 远程 URL 模式** 打包为 Android APK / iOS IPA：
App 壳启动后直接加载线上 H5，功能随 Web 端发布即时更新，无需重新上架。

> 云端开发环境无法安装 Android Studio / Xcode，本仓库已交付**完整工程骨架与配置**（`android/`、`ios/`、`capacitor.config.ts`），在你本地机器按本文档即可完成打包。

---

## 1. 架构与已交付内容

```
capacitor.config.ts          # Capacitor 配置（远程 URL 模式）
www/index.html               # webDir 占位目录（远程模式不承载页面，仅防止 sync 报错）
android/                     # Android 原生工程骨架（已生成并配置权限）
ios/                         # iOS 原生工程骨架（已生成）
src/components/native/capacitor-init.tsx   # App 内初始化：状态栏/返回键/键盘适配
```

**远程 URL 模式关键点（`capacitor.config.ts`）**：

| 配置 | 值 | 说明 |
| --- | --- | --- |
| `appId` | `com.aitravel.app` | 应用包名（上架前可改） |
| `appName` | `AI旅行` | 桌面图标名称 |
| `server.url` | `CAPACITOR_SERVER_URL` 环境变量优先，否则回退 preview 域名 | 当前部署指向 `https://aijourneys.nat100.top`；内网调试可传 `http://<局域网IP>:8080` |
| `server.allowNavigation` | `*.dev.coze.site`、`*.coze.site`、`*.supabase.co`、`*.amap.com`、`*.alipay.com` + `CAPACITOR_EXTRA_DOMAINS` 追加（HTTP 调试时自动追加自身域名） | 放行接口/数据/地图/支付域，其余域跳系统浏览器 |
| `server.androidScheme` | HTTPS 地址为 `https`，HTTP 地址自动为 `http` | 避免混合内容 |
| `webDir` | `www` | 占位目录 |

已集成原生插件：`@capacitor/keyboard`（键盘遮挡）、`@capacitor/status-bar`（状态栏）、`@capacitor/app`（返回键/生命周期）、`@capacitor/haptics`（震动反馈）、`@capacitor/clipboard`（剪贴板）、`@capacitor/geolocation`（定位授权 + 高精度定位）、`@capacitor/local-notifications`（新消息本地通知）、`@capacitor/filesystem`（海报/长图保存到手机文档目录）、`@capawesome/capacitor-badge`（桌面图标角标）。

Android 已配置（`android/app/src/main/AndroidManifest.xml`）：
- 权限（应用侧显式声明）：`INTERNET`、`ACCESS_NETWORK_STATE`、`ACCESS_WIFI_STATE`、`READ_PHONE_STATE`、`ACCESS_COARSE_LOCATION`、`ACCESS_FINE_LOCATION`、`VIBRATE`、`WRITE_EXTERNAL_STORAGE(maxSdkVersion=28)`
- 插件自带权限由 Manifest 合并自动注入（如 `@capacitor/local-notifications` 的 `POST_NOTIFICATIONS`、`@capacitor/filesystem` 的存储读取）
- `usesCleartextTraffic`（仅 HTTP 调试构建）
- `windowSoftInputMode="adjustResize"`（键盘弹出调整布局）

---

## 2. 本地环境准备

| 目标平台 | 依赖 |
| --- | --- |
| Android | JDK 17、Android Studio（含 Android SDK 34+）、Gradle 随项目 wrapper |
| iOS | macOS + Xcode 15+、CocoaPods（`sudo gem install cocoapods`） |

```bash
# 本地拉取代码并安装依赖（仅需一次）
git clone <你的仓库> ai-travel && cd ai-travel
pnpm install
```

> 若本地从零接入而非使用本仓库骨架：`pnpm add @capacitor/core @capacitor/android @capacitor/ios @capacitor/keyboard @capacitor/haptics @capacitor/status-bar @capacitor/app @capacitor/clipboard && pnpm add -D @capacitor/cli`，然后 `npx cap init` 并按第 1 节配置 `capacitor.config.ts`，再 `npx cap add android && npx cap add ios`。

---

## 3. 同步与配置确认

```bash
# 每次修改 capacitor.config.ts / 插件后执行
npx cap sync
```

**发版前必改**：
1. `capacitor.config.ts` → `server.url` 替换为正式域名（必须 HTTPS）；
2. `server.allowNavigation` 增加正式域名通配；
3. 确认线上 H5 已开启 HTTPS 且证书有效（混合内容会导致白屏）。

---

## 3.1 内网穿透调试（未备案域名 / 本地联调）

远程 URL 模式要求 `server.url` 是 HTTPS 地址。正式发版前可用内网穿透把本地/内网 H5 暴露为临时 HTTPS 域名，先在真机跑通全链路，再切正式域名。

**通用流程**：

1. 本地/内网起服务：`pnpm run dev`（或 `pnpm run build && pnpm run start`）；
2. 用穿透工具映射出 HTTPS 公网地址；
3. 打包时注入域名（`capacitor.config.ts` 已支持环境变量，无需改代码）：

```bash
# Windows PowerShell
$env:CAPACITOR_SERVER_URL="https://你的隧道域名"
$env:CAPACITOR_EXTRA_DOMAINS="*.你的隧道域名"
npx cap sync
```

4. 真机安装 App，验证定位/地图/登录/群聊/分享全流程。

**穿透工具对比**：

| 工具 | HTTPS | 固定域名 | 适合场景 |
| --- | --- | --- | --- |
| ngrok | ✅ 自动 | 付费才有固定 | 快速联调，每次重启换域名 |
| cpolar | ✅ | 免费固定二级域名 | 国内访问快，长期内网映射 |
| natapp | ✅ | 免费固定隧道 | 国内，需实名 |
| frp（自建） | 需自备证书 | 自备域名 | 有公网服务器时最稳 |

**注意事项**：
- **支付宝授权回调需固定 HTTPS 域名**：支付宝授权登录的回调地址需在支付宝开放平台登记为固定 HTTPS 域名（免费隧道域名无法通过校验）；短信等其他回调同理。穿透域名仅用于联调页面、地图、定位等不依赖第三方回调的功能。
- `CAPACITOR_EXTRA_DOMAINS` 用逗号分隔追加多个域；域名变化后须重新 `npx cap sync`。
- 请优先使用工具自带 HTTPS；iOS 因 ATS 强制 HTTPS，`cleartext:false` 下 Android 同样要求 HTTPS。

---

## 4. Android 打包 APK / AAB

```bash
npx cap open android   # 用 Android Studio 打开 android/ 工程
```

Android Studio 内：
1. 等待 Gradle Sync 完成；
2. **调试运行**：连接真机/模拟器 → Run ▶；
3. **打调试 APK**：Build → Build App Bundle(s)/APK(s) → Build APK(s)，产物在 `android/app/build/outputs/apk/debug/`；
4. **打正式包**：
   - Build → Generate Signed App Bundle / APK；
   - 创建/选择签名 keystore（妥善保管，丢失无法更新应用）；
   - 选 release，产物 `.aab`（上架 Google Play）或 `.apk`（侧载分发）。

常见问题：
- Gradle 下载慢：配置国内镜像（`gradle-wrapper.properties` 的 distributionUrl 换腾讯云镜像，或开代理）；
- 白屏：检查 `server.url` 可达性、HTTPS 证书、`allowNavigation` 是否包含接口域；
- 键盘遮挡输入框：确认 `AndroidManifest.xml` 的 `adjustResize` 未被覆盖。

---

## 5. iOS 打包 IPA（需 macOS）

```bash
npx cap open ios   # 用 Xcode 打开 ios/App/App.xcworkspace
```

Xcode 内：
1. 首次执行 `cd ios/App && pod install`（CocoaPods 安装原生依赖）；
2. 选择 Team（Apple 开发者账号，免费账号可真机调试 7 天）；
3. **调试运行**：选真机 → Run ▶；
4. **打 IPA**：Product → Archive → Distribute App：
   - Ad Hoc（指定设备内测）/ Development（调试）/ App Store（上架）；
   - 按向导导出 `.ipa`。

注意：
- iOS 要求 `server.url` 必须 HTTPS（ATS 策略），如需 HTTP 调试须在 `Info.plist` 配置 ATS 例外（仅限调试）；
- 状态栏/安全区已在 H5 侧适配（`viewport-fit=cover` + `env(safe-area-inset-*)`），无需原生改动。

---

## 6. H5 侧已做的移动端适配（随 Web 发布自动生效）

| 项 | 实现 |
| --- | --- |
| 键盘遮挡 | `adjustResize` + viewport `interactive-widget=resizes-content`（Chrome 108+）+ 全局 `focusin` 监听自动 `scrollIntoView`（iOS/Android 双端兜底） |
| 安全区 | `viewport-fit=cover`，CSS 变量 `--safe-*` / `env(safe-area-inset-*)`，底部抽屉与群聊输入框避让 |
| 视口 | `100dvh` 动态视口 + `visualViewport` 补偿（`--vvh`） |
| 触控 | 主操作按钮 ≥ 40px（关键 CTA 44px），`-webkit-tap-highlight-color: transparent` |
| 状态栏 | 品牌米白底 `#F6FBF7` + 深色文字（`CapacitorInit` 原生侧设置） |
| 返回键 | Android 物理返回 → `history.back()`，无历史时退出 |
| 手势返回 | 屏幕左/右边缘 24px 内横向滑动 >80px 返回上一页（`EdgeSwipeBack`；iOS 原生左缘手势优先，Android/鸿蒙 WebView 双端兜底） |
| 输入防缩放 | iOS 输入框字号 ≥16px（避免聚焦自动放大） |
| 下拉刷新 | 远程 URL 模式下由 WebView 承载，H5 列表本身支持手动刷新；如需原生下拉刷新可在 `MainActivity` 外层包 `SwipeRefreshLayout`（可选增强，见 Capacitor 社区方案） |

### 6.1 鸿蒙（HarmonyOS）兼容说明

| 系统形态 | 兼容方式 |
| --- | --- |
| HarmonyOS 4.x 及更早（存量主流设备，AOSP 兼容层） | **直接安装第 4 节打包的 Android APK**，无需额外适配 |
| HarmonyOS NEXT（纯血鸿蒙，不再兼容 Android APK） | Capacitor 官方暂未支持 NEXT；本项目为「远程 URL 模式」（H5 跑在 WebView），NEXT 落地路径 = 用 ArkTS + `Web` 组件写一个极简壳，加载同一 H5 正式域名即可 |

**为什么 H5 侧天然兼容鸿蒙**：键盘遮挡（`visualViewport` 补偿）、安全区（`env(safe-area-inset-*)`）、左右边缘手势返回（`EdgeSwipeBack`）、`100dvh` 动态视口均基于标准 Web API，不依赖 Capacitor 插件，任何 WebView 内核（iOS WKWebView / Android Chromium / 鸿蒙 ArkWeb）都可运行。真正需要原生侧处理的是状态栏样式与返回键（`CapacitorInit` 已按平台降级，非 Capacitor 环境自动跳过）。

> 鸿蒙实机验证要点：ArkWeb 内核的 `visualViewport` 与 `env(safe-area-inset-bottom)` 行为需真机确认；若有差异，在 `capacitor-init.tsx` 的 `onVvChange` 与 `globals.css` 的 `--safe-bottom` 兜底值处微调即可。

---

## 7. 发布与更新策略

- **Web 内容更新**：直接部署 H5 到正式域名，App 内即时生效（远程 URL 模式核心优势），无需重新打包上架；
- **原生层更新**（插件/配置/图标）：重新 `npx cap sync` + 打包发版；
- **版本号**：Android 在 `android/app/build.gradle`（versionCode/versionName），iOS 在 Xcode Target → General。

---

## 8. 常见坑速查

| 症状 | 原因与处理 |
| --- | --- |
| App 打开白屏 | `server.url` 不可达/证书无效/`allowNavigation` 未放行接口域 |
| 登录态丢失 | WebView cookie 持久化正常；确认站点 cookie SameSite/Secure 设置与 HTTPS |
| 键盘遮住输入框 | `adjustResize` 被改；iOS 检查 `Keyboard` 插件 `resize: body` 配置 |
| 高德地图不显示 | 高德 JS Key 域名白名单加 `localhost` 与 capacitor 域（`capacitor://localhost`、`https://localhost`），或直接用正式域名调试 |
| iOS 审核被拒（远程加载） | 苹果对「壳应用」审核较严：确保 App 有原生交互价值说明、隐私政策页；4.2/5.1.1 条款提前评估 |
