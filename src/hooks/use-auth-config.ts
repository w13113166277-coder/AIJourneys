'use client';

import { useEffect, useState } from 'react';
import { fetchAuthConfig, type AuthConfig } from '@/lib/api';

/**
 * 登录/功能开关配置（/api/auth/config）共享 Hook
 * ---------------------------------------------------------------
 * 模块级缓存 + 请求去重：多个组件（登录面板/发起参加旅行/我的…）同时使用时
 * 只发一次请求。开关包括 alipay_login_enabled / realname_required / sms_login 等，
 * 用于隐藏但保留的功能入口按开关渲染（默认 false 隐藏）。
 */

let cache: AuthConfig | null = null;
let inflight: Promise<AuthConfig> | null = null;

function loadConfig(): Promise<AuthConfig> {
  if (cache) return Promise.resolve(cache);
  if (!inflight) {
    inflight = fetchAuthConfig()
      .then((cfg) => {
        cache = cfg;
        return cfg;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** 读取登录/功能开关配置（未就绪时返回 null，调用方按开关默认值 false 处理） */
export function useAuthConfig(): AuthConfig | null {
  const [config, setConfig] = useState<AuthConfig | null>(cache);
  useEffect(() => {
    let cancelled = false;
    loadConfig()
      .then((cfg) => {
        if (!cancelled) setConfig(cfg);
      })
      .catch(() => {
        /* 配置拉取失败时保持 null，各入口按默认关闭处理 */
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return config;
}
