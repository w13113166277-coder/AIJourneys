import { NextResponse } from 'next/server';
import { sendSmsCode, SmsError, SMS_SCENARIOS, isValidPhone, type SmsScenario } from '@/server/sms-service';
import { findUserByPhone } from '@/server/users-repo';

export const dynamic = 'force-dynamic';

interface SendBody {
  phone?: unknown;
  scenario?: unknown;
}

/**
 * POST /api/auth/sms/send —— 发送验证码
 * body: { phone, scenario? }
 *   scenario 可选：login | register | forgot | change（对应 4 个模板）
 *   不传时自动区分：已注册→登录模板，未注册→注册模板
 * 60s 重发间隔 / 单号每日上限 / 5 分钟有效（见 sms-service）
 * 模拟模式（SMS_MOCK 或开发环境未配置完整）返回 dev_code 便于调试
 */
export async function POST(request: Request): Promise<Response> {
  let body: SendBody;
  try {
    body = (await request.json()) as SendBody;
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 });
  }
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const rawScenario = typeof body.scenario === 'string' ? body.scenario.trim() : '';

  // 解析场景；未显式指定时按是否已注册自动选择登录/注册模板
  let scenario: SmsScenario;
  if (SMS_SCENARIOS.includes(rawScenario as SmsScenario)) {
    scenario = rawScenario as SmsScenario;
  } else if (isValidPhone(phone)) {
    const existing = await findUserByPhone(phone).catch(() => null);
    scenario = existing ? 'login' : 'register';
  } else {
    scenario = 'login';
  }

  try {
    const result = await sendSmsCode(phone, scenario);
    return NextResponse.json({
      sent: result.sent,
      mock: result.mock,
      scenario,
      retry_after: result.retryAfter,
      ...(result.devCode ? { dev_code: result.devCode } : {}),
    });
  } catch (err) {
    if (err instanceof SmsError) {
      const status = err.code === 'INVALID_PHONE' ? 400 : err.code === 'SMS_NOT_CONFIGURED' ? 503 : 429;
      return NextResponse.json({ error: err.message, code: err.code }, { status });
    }
    console.error('[POST /api/auth/sms/send]', err);
    return NextResponse.json({ error: '验证码发送失败，请稍后重试' }, { status: 500 });
  }
}
