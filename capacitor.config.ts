import type { CapacitorConfig } from '@capacitor/cli';

/**
 * AI旅行 · Capacitor 远程 URL 模式配置
 *
 * 模式说明：App 壳（android/ios 工程）启动后直接加载 server.url 的线上 H5，
 * 本地 webDir（www）仅为占位目录，不承载实际页面。
 *
 * 环境变量（构建/同步时读取，可切换内网穿透或正式域名而无需改代码）：
 *   CAPACITOR_SERVER_URL      覆盖 server.url（如 https://your-tunnel.example.com）
 *   CAPACITOR_EXTRA_DOMAINS   追加 allowNavigation 放行域，逗号分隔
 * 示例：CAPACITOR_SERVER_URL=https://abc.ngrok.app CAPACITOR_EXTRA_DOMAINS=*.ngrok-free.app pnpm run sync
 */
const serverUrl =
  process.env.CAPACITOR_SERVER_URL ||
  'https://179b4647-de5a-4207-bba2-72e891184117.dev.coze.site';
// 局域网 HTTP 调试（如 http://192.168.1.75:8080）自动改用 http scheme + 允许明文流量；
// 生产 HTTPS 域名不受影响。
const isHttp = serverUrl.startsWith('http://');

const config: CapacitorConfig = {
  appId: 'com.aitravel.app',
  appName: 'AI旅行',
  // 远程模式占位目录（仅存放占位页，防止 sync 报错）
  webDir: 'www',
  server: {
    // 线上 H5 地址：env CAPACITOR_SERVER_URL 优先（内网穿透/正式域名），否则回退 preview 域名
    url: serverUrl,
    // 允许 WebView 内导航到这些域（接口/地图/数据服务），其余域走系统浏览器；
    // 内网穿透等额外域用 CAPACITOR_EXTRA_DOMAINS（逗号分隔）追加
    allowNavigation: [
      '*.dev.coze.site',
      '*.coze.site',
      '*.supabase.co',
      '*.amap.com',
      '*.alipay.com',
      ...(isHttp ? [serverUrl.replace(/^https?:\/\//, '')] : []),
      ...(process.env.CAPACITOR_EXTRA_DOMAINS
        ? process.env.CAPACITOR_EXTRA_DOMAINS.split(',').map((d) => d.trim()).filter(Boolean)
        : []),
    ],
    // Android：HTTP 局域网调试用 http scheme + cleartext，HTTPS 用 https + 无明文
    androidScheme: isHttp ? 'http' : 'https',
    cleartext: isHttp,
  },
  android: {
    // 允许 WebView 调试（生产可关闭）
    webContentsDebuggingEnabled: true,
  },
  ios: {
    // iOS 内容从远程加载，本地仅骨架
    contentInset: 'automatic',
  },
  plugins: {
    Keyboard: {
      // 键盘弹出时调整 WebView 视口，避免遮挡输入框（配合 adjustResize）
      resize: 'body' as never,
      resizeOnFullScreen: true,
    } as never,
    StatusBar: {
      // 与品牌页面底色一致（晨光米白）
      backgroundColor: '#F6FBF7',
      style: 'LIGHT',
      overlaysWebView: false,
    } as never,
  },
};

export default config;
