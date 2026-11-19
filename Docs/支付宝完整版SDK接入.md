# 支付宝完整版 SDK 接入说明（App 授权登录）

> 支付宝「App 授权登录」从**极简版 SDK（afservicesdk）**切换到**完整版 SDK（AlipaySDK）**，实现唤起支付宝 App 完成授权并回传 auth_code，兼容 Android / iOS / HarmonyOS（4.x）。

## 服务端 authInfo（已就绪，三端共用）

`GET /api/auth/alipay/app-auth` 返回的 `auth_info` 为标准完整版授权串：

```
apiname=com.alipay.account.auth&app_id=xxx&app_name=mc&auth_type=AUTHACCOUNT&biz_type=openservice&method=alipay.open.auth.sdk.code.get&pid=xxx&product_id=APP_FAST_LOGIN&scope=auth_user&sign_type=RSA2&target_id=xxx&sign=xxx
```

- 生成：`src/server/alipay-service.ts` 的 `buildAlipayAuthInfo()`（RSA2 签名，字典序 key=value 拼接后 sign）。
- `POST` 同路由传 `auth_code` → `exchangeAlipayAuthCode` → 登录会话落地。

## Android（已完成）

- 依赖：`android/app/build.gradle` → `implementation 'com.alipay.sdk:alipaysdk-android:15.8.11'`（完整版 SDK，Maven Central，15.8.09 起改 Maven 依赖）。
- 原生桥：`android/app/src/main/java/com/aitravel/app/AlipayAuthPlugin.java` 用 `com.alipay.sdk.app.AuthTask`：
  - `AuthTask.authV2(authInfo, true)` 同步阻塞 → 必须在子线程执行（防 ANR），结果回主线程 `call.resolve/reject`。
  - `resultStatus == "9000"` 成功，从 `result` 串解析 `auth_code`。
- 前端桥接：`src/lib/native-alipay.ts` 的 `alipayAuth(authInfo)`（`registerPlugin('AlipayAuth')`）。
- 构建：`$env:JAVA_HOME="C:\Users\Administrator\.jdks\temurin-21.0.13\jdk-21.0.13+9"; .\gradlew.bat assembleDebug`。

## iOS（代码就绪，需 macOS + Xcode 构建）

1. 下载完整版 SDK（open.alipay.com）→ `AlipaySDK.framework` + `AlipaySDK.bundle`，拖入 Xcode 工程（Build Phases → Link Binary / Copy Bundle Resources）。
2. 原生桥 `ios/App/App/AlipayAuthPlugin.swift`（已写好）：`AlipaySDK.defaultService()?.auth_V2(withInfo:fromScheme:"aitravel",callback:)` → 解析 `auth_code`。
3. `ios/App/App/AppDelegate.swift`（已改）：`application(_:open:options:)` 调 `AlipaySDK.processAuth_V2Result(url, standbyCallback:)`。
4. `Info.plist` 加 URL Scheme `aitravel`（`CFBundleURLTypes` → `CFBundleURLSchemes` = `aitravel`），与 `fromScheme` 一致。
5. 用 Xcode（macOS）构建签名；Windows 无法编译 iOS。

## HarmonyOS

- **HarmonyOS 4.x（API 9-12）**：直接安装上述 Android APK（兼容层运行），无需额外适配。
- **HarmonyOS NEXT（纯血鸿蒙）**：不兼容 Android APK，需 DevEco Studio + ArkTS 重新实现（Alipay 提供 ohos 版完整版 SDK + `authV2`），Capacitor 官方暂不支持 NEXT，工作量大，建议暂缓。

## 注意

- 完整版 SDK 含「支付 + 授权」，包体积较极简版大（APK 从 4.99MB → 8.93MB）。
- `authInfo` 的 `scope` 用 `auth_user`（获取会员信息），签名随参数自动重算。
- 若授权成功但**不回跳**，检查 `fromScheme`/URL Scheme 是否一致，以及 `processAuth_V2Result` 是否正确接收回跳。
