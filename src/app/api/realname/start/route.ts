import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/server/auth';
import { isValidCertNo } from '@/server/alipay-service';
import { getRealnameApiConfig } from '@/server/settings-repo';
import { verifyIdName } from '@/server/realname-service';
import { markRealNameVerified } from '@/server/users-repo';

export const dynamic = 'force-dynamic';

const startSchema = z.object({
  real_name: z.string().trim().min(2, '请输入真实姓名').max(32),
  cert_no: z.string().trim().min(1, '请输入身份证号'),
});

/**
 * POST /api/realname/start —— 发起实名认证（阿里云市场「身份证二要素」核验）
 * body: { real_name, cert_no }
 * - 已配置实名核验服务：核验姓名与身份证号一致即完成实名，返回 { mode:'api', verified:true }
 * - 未配置：503 REALNAME_NOT_CONFIGURED
 */
export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: '请先登录', code: 'AUTH_REQUIRED' }, { status: 401 });
  }
  if (user.real_name_verified) {
    return NextResponse.json({ error: '你已完成实名认证', code: 'ALREADY_VERIFIED' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 });
  }
  const parsed = startSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '参数不完整' }, { status: 400 });
  }
  const { real_name, cert_no } = parsed.data;
  if (!isValidCertNo(cert_no)) {
    return NextResponse.json({ error: '身份证号格式不正确', code: 'INVALID_CERT_NO' }, { status: 400 });
  }

  try {
    const realnameApi = await getRealnameApiConfig();
    if (!realnameApi.appCode || !realnameApi.apiUrl) {
      return NextResponse.json(
        { error: '实名核验服务暂未配置，请联系管理员', code: 'REALNAME_NOT_CONFIGURED' },
        { status: 503 },
      );
    }
    const { matched } = await verifyIdName(real_name, cert_no);
    if (!matched) {
      return NextResponse.json(
        { error: '姓名与身份证号不一致，请核对后重试', code: 'ID_NAME_MISMATCH' },
        { status: 400 },
      );
    }
    await markRealNameVerified({ userId: user.id, realName: real_name, certNo: cert_no, mock: false });
    return NextResponse.json({ mode: 'api', verified: true });
  } catch (err) {
    console.error('[POST /api/realname/start]', err);
    return NextResponse.json({ error: '实名认证暂时不可用，请稍后重试' }, { status: 500 });
  }
}
