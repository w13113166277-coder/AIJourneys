import { NextResponse } from 'next/server';
import { AlipayError, buildAlipayAuthUrl } from '@/server/alipay-service';
import { OAUTH_STATE_COOKIE } from '@/server/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/auth/alipay/authorize —— 跳转到支付宝授权页
 * 前端直接 location.href 跳转（须带 agreed=1 表示已勾选协议）；state 写 cookie 用于回调防 CSRF。
 * 未配置时返回 503 友好提示（前端禁用入口并提示「即将开放」）。
 */
export async function GET(request: Request): Promise<Response> {
  // 协议勾选兜底校验：未勾选同意《用户协议》与《免责声明》则拒绝跳转
  if (new URL(request.url).searchParams.get('agreed') !== '1') {
    return NextResponse.json(
      { error: '请先勾选并同意《用户协议》和《免责声明》', code: 'TERMS_NOT_AGREED' },
      { status: 400 },
    );
  }
  try {
    const { url, state } = await buildAlipayAuthUrl();
    const res = NextResponse.redirect(url);
    res.cookies.set(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      secure: process.env.COZE_PROJECT_ENV === 'PROD',
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
    const back = new URL(request.url).searchParams.get('redirect');
    if (back && back.startsWith('/')) {
      res.cookies.set('qw_oauth_redirect', back, {
        httpOnly: true,
        secure: process.env.COZE_PROJECT_ENV === 'PROD',
        sameSite: 'lax',
        path: '/',
        maxAge: 600,
      });
    }
    return res;
  } catch (err) {
    if (err instanceof AlipayError && err.code === 'NOT_CONFIGURED') {
      return NextResponse.json(
        { error: '支付宝登录暂未开放，管理员配置后自动启用', code: 'ALIPAY_NOT_CONFIGURED' },
        { status: 503 },
      );
    }
    console.error('[GET /api/auth/alipay/authorize]', err);
    return NextResponse.json({ error: '支付宝登录暂时不可用，请稍后重试' }, { status: 500 });
  }
}
