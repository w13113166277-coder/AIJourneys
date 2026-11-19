/**
 * 功能开关（特性开关）
 * ---------------------------------------------------------------
 * 登录方式：手机号验证码 + 支付宝一键登录 + 演示/模拟（无用户名密码、无微信）。
 * 实名认证：走阿里云市场「身份证二要素」核验（后台配置 AppCode + 调用地址），
 * 由 `realnameRequired()` 控制发起/参加旅行是否强制实名。
 *
 *   ALIPAY_LOGIN_ENABLED=true   强制启用支付宝登录入口（未设置=按配置自动判断）
 *   REALNAME_REQUIRED=true      发起/参加旅行强制实名（默认 false 不要求）
 */

/**
 * 支付宝登录入口开关：环境变量显式配置优先；未设置时按「已配置或 mock 降级」自动启用。
 *   ALIPAY_LOGIN_ENABLED=true   强制开启入口
 *   ALIPAY_LOGIN_ENABLED=false  强制关闭入口
 *   （未设置）                   自动：usable=true（支付宝已配置或开发环境 mock 降级）时开启
 */
export function alipayLoginEnabled(usable = false): boolean {
  const flag = process.env.ALIPAY_LOGIN_ENABLED;
  if (flag === 'true' || flag === '1') return true;
  if (flag === 'false' || flag === '0') return false;
  return usable;
}

/** 发起/参加旅行实名认证要求开关（暂时关闭；置 true 恢复 REALNAME_REQUIRED 拦截） */
export function realnameRequired(): boolean {
  const flag = process.env.REALNAME_REQUIRED;
  return flag === 'true' || flag === '1';
}
