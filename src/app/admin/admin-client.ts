/** 管理后台前端 API 封装（同源 cookie 会话，401 时跳登录页） */

export class AdminApiError extends Error {
  status: number;
  code: string | null;
  fields?: Record<string, string[]>;
  constructor(
    message: string,
    status: number,
    code: string | null,
    fields?: Record<string, string[]>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

async function parse<T>(res: Response): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // ignore
  }
  if (!res.ok) {
    const obj = (body ?? {}) as {
      error?: string;
      code?: string;
      fields?: Record<string, string[]>;
    };
    if (res.status === 401 && typeof window !== 'undefined') {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.href = `/admin/login?next=${next}`;
    }
    throw new AdminApiError(obj.error ?? `请求失败（${res.status}）`, res.status, obj.code ?? null, obj.fields);
  }
  return body as T;
}

export function adminGet<T>(url: string): Promise<T> {
  return fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' }).then(
    (r) => parse<T>(r),
  );
}

export function adminSend<T>(url: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown): Promise<T> {
  return fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((r) => parse<T>(r));
}

/* ------------------------------- 类型 ------------------------------- */

export interface AdminStats {
  poi_count: number;
  trip_count: number;
  participant_count: number;
  guide_count: number;
  user_count: number;
  favorite_count: number;
  upcoming_trip_count: number;
}

export interface TrendPoint {
  date: string;
  users: number;
  trips: number;
  guides: number;
}

export interface AdminStatsExt extends AdminStats {
  comment_count: number;
  notification_count: number;
  active_user_count: number;
  disabled_user_count: number;
  trend: TrendPoint[];
}

export interface AdminPoi {
  id: number;
  poi_id: string | null;
  name: string;
  category: string;
  category_tab: string;
  city: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  price: number | null;
  price_text: string | null;
  free: boolean;
  image: string | null;
  source: string;
  updated_at: string;
  created_at: string;
  trip_count: number;
}

export interface AdminGuide {
  id: number;
  poi_id: number;
  user_id: number;
  title: string;
  travel_date: string | null;
  days: number;
  budget: number | null;
  source: 'ai' | 'custom';
  score: number;
  created_at: string;
  poi_name: string;
  author: string;
  is_public: boolean;
  status: 'active' | 'removed';
  like_count: number;
  comment_count: number;
}

export interface AdminTrip {
  id: number;
  poi_id: number;
  title: string;
  creator_name: string;
  creator_contact: string;
  depart_date: string;
  max_people: number;
  status: string;
  created_at: string;
  poi_name: string;
  poi_city: string;
  participant_count: number;
}

export interface AdminParticipant {
  id: number;
  user_id: number | null;
  name: string;
  contact: string;
  avatar_url: string | null;
  created_at: string;
}

export interface AdminUser {
  id: number;
  openid: string;
  nickname: string;
  avatar_url: string | null;
  phone: string | null;
  created_at: string;
  points: number;
  create_trip_banned_until: string | null;
  username: string | null;
  real_name_verified: boolean;
  real_name: string | null;
  status: 'active' | 'disabled';
  guide_count: number;
  trip_count: number;
  favorite_count: number;
}

export interface AdminComment {
  id: number;
  guide_id: number;
  user_id: number | null;
  parent_id: number | null;
  content: string;
  created_at: string;
  author_name: string;
  guide_title: string;
}

export interface AdminSettingsView {
  amap: {
    js_key_configured: boolean;
    js_key_preview: string | null;
    security_code_configured: boolean;
    service_key_configured: boolean;
    service_key_preview: string | null;
  };
  flyai: {
    api_key_configured: boolean;
    api_key_preview: string | null;
  };
  bailian: {
    api_key_configured: boolean;
    api_key_preview: string | null;
    model: string;
  };
  alisms: {
    access_key_id_configured: boolean;
    access_key_id_preview: string | null;
    access_key_secret_configured: boolean;
    sign_name_configured: boolean;
    sign_name: string | null;
    template_login_configured: boolean;
    template_login_preview: string | null;
    template_register_configured: boolean;
    template_register_preview: string | null;
    template_forgot_configured: boolean;
    template_forgot_preview: string | null;
    template_change_configured: boolean;
    template_change_preview: string | null;
    ready: boolean;
    mock: boolean;
  };
  alipay: {
    app_id_configured: boolean;
    app_id: string | null;
    pid_configured: boolean;
    pid: string | null;
    aes_key_configured: boolean;
    private_key_configured: boolean;
    public_key_configured: boolean;
    oauth_redirect_configured: boolean;
    oauth_redirect: string | null;
    login_ready: boolean;
    real_ready: boolean;
  };
  realname: {
    appcode_configured: boolean;
    api_url_configured: boolean;
    api_url: string | null;
    ready: boolean;
  };
}

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}
