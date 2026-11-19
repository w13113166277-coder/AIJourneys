'use client';

import { useCallback, useEffect, useState } from 'react';
import { fetchMe, logout as apiLogout } from '@/lib/api';
import type { CurrentUser } from '@/lib/types';

interface UseUserResult {
  user: CurrentUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

/** 当前登录用户：mount 时拉取一次，登录/绑定手机号后可 refresh */
export function useUser(): UseUserResult {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const res = await fetchMe();
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiLogout();
    } finally {
      setUser(null);
    }
  }, []);

  return { user, loading, refresh, logout };
}
