/**
 * 登录模式开关（开发测试用）
 * ---------------------------------------------------------------
 * 当前版本为方便开发联调，默认启用【模拟登录】。
 *
 * 切换方式（部署环境变量）：
 *   SIMULATE_LOGIN=true   显式开启模拟登录（默认，非生产环境无需设置）
 *   SIMULATE_LOGIN=false  关闭模拟登录，恢复真实登录（手机号验证码 + 支付宝一键登录）
 *
 * 生产环境（COZE_PROJECT_ENV=PROD）默认关闭，避免正式环境误开模拟登录；
 * 如确需在生产临时联调，可显式设置 SIMULATE_LOGIN=true。
 */
export function simulateLoginEnabled(): boolean {
  const flag = process.env.SIMULATE_LOGIN;
  if (flag === 'true' || flag === '1') return true;
  if (flag === 'false' || flag === '0') return false;
  // 未显式配置：非生产环境默认开启模拟登录，生产环境默认关闭
  return process.env.COZE_PROJECT_ENV !== 'PROD';
}

/** dev 模拟用户的 openid 前缀（与真实微信 openid 隔离，便于后期清理） */
export const DEV_OPENID_PREFIX = 'dev:';
