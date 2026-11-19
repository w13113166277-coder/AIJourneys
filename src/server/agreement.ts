/**
 * 用户协议与免责声明 —— 服务端常量与同意记录
 * 协议全文见前端共享模块 src/lib/agreement.ts（版本号两处保持一致）
 */
import { getSupabaseClient } from '../storage/database/supabase-client';

/** 当前协议版本（协议内容变更时递增，用户登录/注册时重新记录同意） */
export const AGREEMENT_VERSION = 'v1-2026-10-23';

/**
 * 记录用户已同意当前版本协议（幂等：版本一致时不重复写）
 * 在注册、密码登录、支付宝登录回调成功后调用；返回是否发生了写入
 */
export async function recordAgreement(userId: number, currentVersion: string | null): Promise<boolean> {
  if (currentVersion === AGREEMENT_VERSION) return false;
  const client = getSupabaseClient();
  const { error } = await client
    .from('users')
    .update({ agreement_version: AGREEMENT_VERSION, agreed_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw new Error(`记录协议同意失败: ${error.message}`);
  return true;
}
