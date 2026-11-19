import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { deleteSession, SESSION_COOKIE } from '@/server/auth';

export const dynamic = 'force-dynamic';

/** POST /api/auth/logout 退出登录 */
export async function POST(): Promise<Response> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (token) await deleteSession(token);
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(SESSION_COOKIE);
    return res;
  } catch (err) {
    console.error('[POST /api/auth/logout]', err);
    return NextResponse.json({ error: '退出失败，请稍后重试' }, { status: 500 });
  }
}
