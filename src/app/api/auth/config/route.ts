import { NextResponse } from 'next/server';
import { simulateLoginEnabled } from '@/server/login-mode';
import { isSmsConfigured, isSmsMock } from '@/server/sms-service';
import { getAlipayConfig } from '@/server/settings-repo';
import { isAlipayConfigured, isAlipayMock } from '@/server/alipay-service';
import { alipayLoginEnabled, realnameRequired } from '@/server/feature-flags';

export const dynamic = 'force-dynamic';

/**
 * GET /api/auth/config 前端据此决定登录引导方式
 * - login_mode: 'sms' 手机号+短信验证码（默认）
 *               'simulate' 开发模拟登录面板（SIMULATE_LOGIN 开启时叠加显示快捷入口）
 * - sms: { configured, mock } 短信服务配置状态（mock 时验证码在响应 dev_code 中返回，仅调试）
 * - 用户名密码登录、微信登录、修改密码已移除（仅保留手机号验证码 + 支付宝一键登录 + 演示/模拟）
 */
export async function GET(): Promise<Response> {
  const simulate = simulateLoginEnabled();
  const [configured, mock, alipayCfg] = await Promise.all([
    isSmsConfigured(),
    isSmsMock(),
    getAlipayConfig(),
  ]);
  const alipayConfigured = isAlipayConfigured(alipayCfg);
  const alipayMock = isAlipayMock(alipayCfg);
  return NextResponse.json({
    login_mode: simulate ? 'simulate' : 'sms',
    simulate_login: simulate,
    /** 用户名密码登录（已移除，恒 false） */
    password_login: false,
    /** 支付宝登录入口开关：env 显式开关优先，未设置时「已配置」自动启用 */
    alipay_login_enabled: alipayLoginEnabled(alipayConfigured),
    alipay: { configured: alipayConfigured, mock: alipayMock },
    /** 发起/参加旅行实名认证要求开关（默认 false 不要求） */
    realname_required: realnameRequired(),
    /** 短信验证码登录入口开关：短信已配置或 mock 降级时自动启用 */
    sms_login: configured || mock,
    sms: { configured, mock },
  });
}
