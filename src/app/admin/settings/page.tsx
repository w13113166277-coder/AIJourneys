'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminGet, adminSend, type AdminSettingsView } from '../admin-client';

interface AmapGeocodeResult {
  result: { formatted: string; lng: number; lat: number } | null;
  message?: string;
}

interface AmapPoiSearchResult {
  pois: Array<{
    name: string;
    city: string;
    district: string;
    address: string;
    location: { lng: number; lat: number };
  }>;
}

/** 系统配置：推荐源 Key / 高德 Key / 修改密码 */
export default function AdminSettingsPage(): React.ReactElement {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [view, setView] = useState<AdminSettingsView | null>(null);
  const [tab, setTab] = useState('flyai');
  // 输入为空表示不修改（后端只回脱敏预览）
  const [form, setForm] = useState({
    amap_js_key: '',
    amap_security_code: '',
    amap_web_key: '',
    flyai_api_key: '',
    bailian_api_key: '',
    bailian_model: '',
    alisms_access_key_id: '',
    alisms_access_key_secret: '',
    alisms_sign_name: '',
    alisms_template_login: '',
    alisms_template_register: '',
    alisms_template_forgot: '',
    alisms_template_change: '',
    alipay_app_id: '',
    alipay_pid: '',
    alipay_aes_key: '',
    alipay_private_key: '',
    alipay_public_key: '',
    alipay_oauth_redirect: '',
    realname_appcode: '',
    realname_api_url: '',
  });

  // 短信连通性测试
  const [smsPhone, setSmsPhone] = useState('');
  const [smsTesting, setSmsTesting] = useState(false);
  const [smsResult, setSmsResult] = useState('');

  // 百炼连通性测试
  const [bailianTesting, setBailianTesting] = useState(false);
  const [bailianResult, setBailianResult] = useState('');

  const [pwd, setPwd] = useState({ old_password: '', new_password: '' });
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // 高德工具测试
  const [geoAddress, setGeoAddress] = useState('');
  const [geoResult, setGeoResult] = useState('');
  const [poiKeyword, setPoiKeyword] = useState('');
  const [poiCity, setPoiCity] = useState('');
  const [poiResult, setPoiResult] = useState('');

  const loadSettings = useCallback(async (): Promise<void> => {
    setView(await adminGet<AdminSettingsView>('/admin/api/settings'));
  }, []);

  useEffect(() => {
    void loadSettings().finally(() => setLoading(false));
  }, [loadSettings]);

  async function saveKeys(): Promise<void> {
    setSaving(true);
    setMessage(null);
    try {
      await adminSend('/admin/api/settings', 'PUT', {
        ...(form.amap_js_key.trim() ? { js_key: form.amap_js_key.trim() } : {}),
        ...(form.amap_security_code.trim() ? { security_code: form.amap_security_code.trim() } : {}),
        ...(form.amap_web_key.trim() ? { service_key: form.amap_web_key.trim() } : {}),
        ...(form.flyai_api_key.trim() ? { flyai_api_key: form.flyai_api_key.trim() } : {}),
        ...(form.bailian_api_key.trim() ? { bailian_api_key: form.bailian_api_key.trim() } : {}),
        ...(form.bailian_model.trim() ? { bailian_model: form.bailian_model.trim() } : {}),
        ...(form.alisms_access_key_id.trim() ? { alisms_access_key_id: form.alisms_access_key_id.trim() } : {}),
        ...(form.alisms_access_key_secret.trim() ? { alisms_access_key_secret: form.alisms_access_key_secret.trim() } : {}),
        ...(form.alisms_sign_name.trim() ? { alisms_sign_name: form.alisms_sign_name.trim() } : {}),
        ...(form.alisms_template_login.trim() ? { alisms_template_login: form.alisms_template_login.trim() } : {}),
        ...(form.alisms_template_register.trim() ? { alisms_template_register: form.alisms_template_register.trim() } : {}),
        ...(form.alisms_template_forgot.trim() ? { alisms_template_forgot: form.alisms_template_forgot.trim() } : {}),
        ...(form.alisms_template_change.trim() ? { alisms_template_change: form.alisms_template_change.trim() } : {}),
        ...(form.alipay_app_id.trim() ? { alipay_app_id: form.alipay_app_id.trim() } : {}),
        ...(form.alipay_pid.trim() ? { alipay_pid: form.alipay_pid.trim() } : {}),
        ...(form.alipay_aes_key.trim() ? { alipay_aes_key: form.alipay_aes_key.trim() } : {}),
        ...(form.alipay_private_key.trim() ? { alipay_private_key: form.alipay_private_key } : {}),
        ...(form.alipay_public_key.trim() ? { alipay_public_key: form.alipay_public_key } : {}),
        ...(form.alipay_oauth_redirect.trim() ? { alipay_oauth_redirect: form.alipay_oauth_redirect.trim() } : {}),
        ...(form.realname_appcode.trim() ? { realname_appcode: form.realname_appcode.trim() } : {}),
        ...(form.realname_api_url.trim() ? { realname_api_url: form.realname_api_url.trim() } : {}),
      });
      await loadSettings();
      setForm({
        amap_js_key: '',
        amap_security_code: '',
        amap_web_key: '',
        flyai_api_key: '',
        bailian_api_key: '',
        bailian_model: '',
        alisms_access_key_id: '',
        alisms_access_key_secret: '',
        alisms_sign_name: '',
        alisms_template_login: '',
        alisms_template_register: '',
        alisms_template_forgot: '',
        alisms_template_change: '',
        alipay_app_id: '',
        alipay_pid: '',
        alipay_aes_key: '',
        alipay_private_key: '',
        alipay_public_key: '',
        alipay_oauth_redirect: '',
        realname_appcode: '',
        realname_api_url: '',
      });
      setMessage({ ok: true, text: '配置已保存' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : '保存失败' });
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(): Promise<void> {
    setPwdSaving(true);
    setPwdMsg(null);
    try {
      await adminSend('/admin/api/settings/password', 'POST', pwd);
      setPwdMsg({ ok: true, text: '密码已修改，下次登录生效' });
      setPwd({ old_password: '', new_password: '' });
    } catch (e) {
      setPwdMsg({ ok: false, text: e instanceof Error ? e.message : '修改失败' });
    } finally {
      setPwdSaving(false);
    }
  }

  async function testGeocode(): Promise<void> {
    setGeoResult('查询中…');
    try {
      const res = await adminGet<AmapGeocodeResult>(`/admin/api/amap/geocode?address=${encodeURIComponent(geoAddress)}`);
      if (!res.result) {
        setGeoResult(res.message || '未解析到坐标');
        return;
      }
      setGeoResult(
        `${res.result.formatted}  →  经度 ${res.result.lng}，纬度 ${res.result.lat}（GCJ-02，火星坐标）`,
      );
    } catch (e) {
      setGeoResult(e instanceof Error ? e.message : '查询失败');
    }
  }

  async function testPoi(): Promise<void> {
    setPoiResult('查询中…');
    try {
      const sp = new URLSearchParams({ keywords: poiKeyword });
      if (poiCity.trim()) sp.set('city', poiCity.trim());
      const res = await adminGet<AmapPoiSearchResult>(`/admin/api/amap/poi?${sp.toString()}`);
      if (res.pois.length === 0) {
        setPoiResult('未找到 POI');
        return;
      }
      setPoiResult(
        res.pois
          .slice(0, 5)
          .map(
            (p) =>
              `${p.name}（${p.city}${p.district}${p.address}） 经纬度 ${p.location.lng},${p.location.lat}`,
          )
          .join('\n'),
      );
    } catch (e) {
      setPoiResult(e instanceof Error ? e.message : '查询失败');
    }
  }

  async function testSms(): Promise<void> {
    setSmsTesting(true);
    setSmsResult('发送测试中…');
    try {
      const res = await adminSend<{ ok: boolean; detail: string }>(
        '/admin/api/settings/sms-test',
        'POST',
        { phone: smsPhone.trim() },
      );
      setSmsResult(`✅ ${res.detail}`);
    } catch (e) {
      setSmsResult(`❌ ${e instanceof Error ? e.message : '测试失败'}`);
    } finally {
      setSmsTesting(false);
    }
  }

  async function testBailian(): Promise<void> {
    setBailianTesting(true);
    setBailianResult('测试中…');
    try {
      const res = await adminSend<{ ok: boolean; detail: string }>(
        '/admin/api/settings/bailian-test',
        'POST',
        {},
      );
      setBailianResult(res.ok ? `✅ ${res.detail}` : `❌ ${res.detail}`);
    } catch (e) {
      setBailianResult(`❌ ${e instanceof Error ? e.message : '测试失败'}`);
    } finally {
      setBailianTesting(false);
    }
  }

  if (loading) {
    return <p className="py-10 text-center text-sm text-slate-400">加载中…</p>;
  }

  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">系统配置</h1>
        <p className="mt-1 text-sm text-slate-500">推荐源与地图服务密钥（仅服务端使用，不下发浏览器）</p>
      </div>

      {message && (
        <div
          className={`mb-4 rounded-xl px-4 py-3 text-sm ${message.ok ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}
        >
          {message.text}
        </div>
      )}

      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            ['flyai', '推荐与 AI'],
            ['amap', '地图'],
            ['sms', '短信'],
            ['alipay', '支付宝'],
            ['realname', '实名核验'],
            ['account', '账号'],
          ] as Array<[string, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`h-9 rounded-lg px-4 text-sm font-medium transition ${
              tab === k ? 'bg-emerald-500 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 演示模式 */}
      {tab === 'account' && (
      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-base font-bold text-slate-900">演示模式</h2>
        <p className="mb-4 text-xs text-slate-500">
          「一键体验」按钮（登录页）会登录为固定账号「演示用户」，预置 2 条攻略 + 1 个进行中的旅行。
          重置会清空该账号的旅行/攻略/通知/收藏并重新种子，用于演示前恢复干净环境。
        </p>
        <button
          type="button"
          disabled={resetting}
          onClick={async () => {
            if (resetting) return;
            if (!window.confirm('确认清空「演示用户」的全部数据并重新生成演示数据？')) return;
            setResetting(true);
            setMessage(null);
            try {
              const res = await adminSend<{ ok: boolean; guides: number; trips: number }>('/admin/api/demo/reset', 'POST', {});
              setMessage({ ok: true, text: `演示数据已重置：攻略 ${res.guides} 条、旅行 ${res.trips} 个` });
            } catch (err) {
              setMessage({ ok: false, text: err instanceof Error ? err.message : '重置失败' });
            } finally {
              setResetting(false);
            }
          }}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700 disabled:opacity-50"
        >
          {resetting ? '重置中…' : '一键重置演示数据'}
        </button>
      </section>
      )}

      {/* 推荐源 Key */}
      {tab === 'flyai' && (<>
      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-base font-bold text-slate-900">智能推荐源 API Key</h2>
        <p className="mb-4 text-xs text-slate-500">
          用于服务端调用智能推荐 MCP（游玩点推荐 / 关键词搜索 / AI 攻略生成）。
          当前状态：
          {view?.flyai.api_key_configured ? (
            <span className="font-medium text-emerald-600">已配置（{view.flyai.api_key_preview}）</span>
          ) : (
            <span className="font-medium text-rose-500">未配置（推荐功能不可用）</span>
          )}
        </p>
        <label className="mb-1 block text-xs font-medium text-slate-500">API Key（sk- 开头，输入即覆盖）</label>
        <input
          value={form.flyai_api_key}
          onChange={(e) => setForm((f) => ({ ...f, flyai_api_key: e.target.value }))}
          placeholder={view?.flyai.api_key_configured ? '已配置，输入新值覆盖' : 'sk-…'}
          className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
        />
      </section>

      {/* 阿里云百炼（AI 攻略生成） */}
      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-base font-bold text-slate-900">阿里云百炼（AI 攻略生成）</h2>
        <p className="mb-4 text-xs text-slate-500">
          配置后 AI 攻略生成优先调用百炼通义千问模型（DashScope OpenAI 兼容端点，仅服务端使用）；未配置时回退飞猪推荐源通道。
          当前状态：
          {view?.bailian.api_key_configured ? (
            <span className="font-medium text-emerald-600">已配置（{view.bailian.api_key_preview}）</span>
          ) : (
            <span className="font-medium text-amber-500">未配置（当前走飞猪通道）</span>
          )}
        </p>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">API Key（sk- 开头，输入即覆盖）</label>
            <input
              value={form.bailian_api_key}
              onChange={(e) => setForm((f) => ({ ...f, bailian_api_key: e.target.value }))}
              placeholder={view?.bailian.api_key_configured ? '已配置，输入新值覆盖' : 'sk-…'}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              攻略生成模型（当前：{view?.bailian.model ?? 'qwen-plus'}）
            </label>
            <input
              value={form.bailian_model}
              onChange={(e) => setForm((f) => ({ ...f, bailian_model: e.target.value }))}
              placeholder="qwen-plus（默认）/ qwen-max / qwen-turbo / qwen-flash"
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button
            onClick={() => void saveKeys()}
            disabled={saving}
            className="h-10 rounded-lg bg-emerald-500 px-5 text-sm font-medium text-white transition hover:bg-emerald-600 disabled:opacity-50"
          >
            {saving ? '保存中…' : '保存百炼配置'}
          </button>
        </div>
        <div className="mt-4 border-t border-slate-100 pt-4">
          <label className="mb-1 block text-xs font-medium text-slate-500">连通性测试（发一条最小对话请求验证 Key 与模型）</label>
          <button
            onClick={() => void testBailian()}
            disabled={bailianTesting || !view?.bailian.api_key_configured}
            className="h-10 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {bailianTesting ? '测试中…' : '执行测试'}
          </button>
          {bailianResult && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{bailianResult}</pre>}
        </div>
      </section>
      </>)}

      {/* 高德 Key */}
      {tab === 'amap' && (
      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-base font-bold text-slate-900">高德地图</h2>
        <p className="mb-4 text-xs text-slate-500">
          JS API Key 与安全密钥用于浏览器端地图；Web 服务 Key 仅服务端用于搜索定位与逆地理编码。
        </p>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              JS API Key{view?.amap.js_key_configured ? `（已配置 ${view.amap.js_key_preview}）` : '（未配置）'}
            </label>
            <input
              value={form.amap_js_key}
              onChange={(e) => setForm((f) => ({ ...f, amap_js_key: e.target.value }))}
              placeholder={view?.amap.js_key_configured ? '已配置，输入新值覆盖' : '高德 JS API Key'}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              安全密钥 securityJsCode{view?.amap.security_code_configured ? '（已配置）' : '（未配置）'}
            </label>
            <input
              value={form.amap_security_code}
              onChange={(e) => setForm((f) => ({ ...f, amap_security_code: e.target.value }))}
              placeholder={view?.amap.security_code_configured ? '已配置，输入新值覆盖' : '安全密钥'}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              Web 服务 Key{view?.amap.service_key_configured ? `（已配置 ${view.amap.service_key_preview}）` : '（未配置）'}
            </label>
            <input
              value={form.amap_web_key}
              onChange={(e) => setForm((f) => ({ ...f, amap_web_key: e.target.value }))}
              placeholder={view?.amap.service_key_configured ? '已配置，输入新值覆盖' : 'Web 服务 Key'}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </div>
        </div>
        <button
          onClick={() => void saveKeys()}
          disabled={saving}
          className="mt-4 h-10 rounded-lg bg-emerald-500 px-5 text-sm font-medium text-white transition hover:bg-emerald-600 disabled:opacity-50"
        >
          {saving ? '保存中…' : '保存配置'}
        </button>
      </section>
      )}

      {/* 阿里云短信 */}
      {tab === 'sms' && (
      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-base font-bold text-slate-900">阿里云短信验证码</h2>
        <p className="mb-4 text-xs text-slate-500">
          短信服务 dysmsapi（SendSms），用于用户端手机号验证码登录/注册，支持登录/注册/找回密码/修改密码四类模板。
          当前状态：
          {view?.alisms.ready ? (
            <span className="font-medium text-emerald-600">已配置，真实短信通道</span>
          ) : (
            <span className="font-medium text-amber-500">
              未配置完整（{view?.alisms.mock ? '当前走模拟验证码路径' : '登录不可用'}）
            </span>
          )}
        </p>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              AccessKey ID{view?.alisms.access_key_id_configured ? `（已配置 ${view.alisms.access_key_id_preview}）` : '（未配置）'}
            </label>
            <input
              value={form.alisms_access_key_id}
              onChange={(e) => setForm((f) => ({ ...f, alisms_access_key_id: e.target.value }))}
              placeholder={view?.alisms.access_key_id_configured ? '已配置，输入新值覆盖' : 'LTAI…'}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              AccessKey Secret{view?.alisms.access_key_secret_configured ? '（已配置，不展示）' : '（未配置）'}
            </label>
            <input
              value={form.alisms_access_key_secret}
              onChange={(e) => setForm((f) => ({ ...f, alisms_access_key_secret: e.target.value }))}
              placeholder={view?.alisms.access_key_secret_configured ? '已配置，输入新值覆盖' : 'AccessKey Secret'}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              短信签名 SignName{view?.alisms.sign_name_configured ? `（当前：${view.alisms.sign_name}）` : '（未配置）'}
            </label>
            <input
              value={form.alisms_sign_name}
              onChange={(e) => setForm((f) => ({ ...f, alisms_sign_name: e.target.value }))}
              placeholder={view?.alisms.sign_name_configured ? '已配置，输入新值覆盖' : '如：阿里云'}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">
                登录模板{view?.alisms.template_login_configured ? `（已配置 ${view.alisms.template_login_preview}）` : '（未配置）'}
              </label>
              <input
                value={form.alisms_template_login}
                onChange={(e) => setForm((f) => ({ ...f, alisms_template_login: e.target.value }))}
                placeholder={view?.alisms.template_login_configured ? '已配置，输入新值覆盖' : 'SMS_…'}
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">
                注册模板{view?.alisms.template_register_configured ? `（已配置 ${view.alisms.template_register_preview}）` : '（未配置）'}
              </label>
              <input
                value={form.alisms_template_register}
                onChange={(e) => setForm((f) => ({ ...f, alisms_template_register: e.target.value }))}
                placeholder={view?.alisms.template_register_configured ? '已配置，输入新值覆盖' : 'SMS_…'}
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">
                找回密码模板{view?.alisms.template_forgot_configured ? `（已配置 ${view.alisms.template_forgot_preview}）` : '（未配置）'}
              </label>
              <input
                value={form.alisms_template_forgot}
                onChange={(e) => setForm((f) => ({ ...f, alisms_template_forgot: e.target.value }))}
                placeholder={view?.alisms.template_forgot_configured ? '已配置，输入新值覆盖' : 'SMS_…'}
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">
                修改密码模板{view?.alisms.template_change_configured ? `（已配置 ${view.alisms.template_change_preview}）` : '（未配置）'}
              </label>
              <input
                value={form.alisms_template_change}
                onChange={(e) => setForm((f) => ({ ...f, alisms_template_change: e.target.value }))}
                placeholder={view?.alisms.template_change_configured ? '已配置，输入新值覆盖' : 'SMS_…'}
                className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
              />
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button
            onClick={() => void saveKeys()}
            disabled={saving}
            className="h-10 rounded-lg bg-emerald-500 px-5 text-sm font-medium text-white transition hover:bg-emerald-600 disabled:opacity-50"
          >
            {saving ? '保存中…' : '保存短信配置'}
          </button>
        </div>
        <div className="mt-4 border-t border-slate-100 pt-4">
          <label className="mb-1 block text-xs font-medium text-slate-500">连通性测试（发送一条测试验证码到指定手机）</label>
          <div className="flex gap-2">
            <input
              value={smsPhone}
              onChange={(e) => setSmsPhone(e.target.value)}
              placeholder="11 位测试手机号"
              inputMode="numeric"
              maxLength={11}
              className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
            <button
              onClick={() => void testSms()}
              disabled={smsTesting || !/^1\d{10}$/.test(smsPhone.trim())}
              className="h-10 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              {smsTesting ? '测试中…' : '发送测试'}
            </button>
          </div>
          {smsResult && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{smsResult}</pre>}
        </div>
      </section>
      )}

      {/* 支付宝开放平台 */}
      {tab === 'alipay' && (
      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-700">
          <span className="mt-0.5 shrink-0 rounded-full bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold text-white">自动启用</span>
          <span>
            支付宝登录入口在<b className="mx-0.5">配置齐备后自动启用</b>（环境变量 ALIPAY_LOGIN_ENABLED 可强制开/关）。
            正式上线还需<b className="mx-0.5">支付宝企业账号认证</b>并在开放平台开通「获取会员信息」产品。
          </span>
        </div>
        <h2 className="mb-1 text-base font-bold text-slate-900">支付宝开放平台</h2>
        <p className="mb-4 text-xs text-slate-500">
          配置就绪度（alipay.system.oauth.token / alipay.user.info.share / alipay.user.phone.share）：
          {view?.alipay.real_ready ? (
            <span className="ml-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-600">真实通道已就绪（登录入口已启用）</span>
          ) : view?.alipay.login_ready ? (
            <span className="ml-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-600">已配置（开发环境 mock 降级，登录入口已启用）</span>
          ) : (
            <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-500">未配置（登录入口隐藏）</span>
          )}
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              AppID {view?.alipay.app_id_configured && <span className="text-emerald-600">（当前：{view.alipay.app_id}）</span>}
            </span>
            <input
              value={form.alipay_app_id}
              onChange={(e) => setForm({ ...form, alipay_app_id: e.target.value })}
              placeholder="如 202100XXXXXXXXXX（留空不修改）"
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              合作伙伴身份 PID {view?.alipay.pid_configured && <span className="text-emerald-600">（当前：{view.alipay.pid}）</span>}
            </span>
            <input
              value={form.alipay_pid}
              onChange={(e) => setForm({ ...form, alipay_pid: e.target.value })}
              placeholder="如 2088XXXXXXXXXXXX（App 授权登录用，留空不修改）"
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              AES 密钥（解密手机号） {view?.alipay.aes_key_configured && <span className="text-emerald-600">✓ 已配置</span>}
            </span>
            <input
              value={form.alipay_aes_key}
              onChange={(e) => setForm({ ...form, alipay_aes_key: e.target.value })}
              placeholder="base64 密钥，如 +9Ydi0zT5Frz+F2p1s6xYA==（解密 alipay.user.phone.share 手机号，留空不修改）"
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              授权回调地址（OAuth） {view?.alipay.oauth_redirect_configured && <span className="text-emerald-600">✓ 已配置</span>}
            </span>
            <input
              value={form.alipay_oauth_redirect}
              onChange={(e) => setForm({ ...form, alipay_oauth_redirect: e.target.value })}
              placeholder={view?.alipay.oauth_redirect ?? 'https://你的域名/api/auth/alipay/callback（留空不修改）'}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </label>
          <label className="block md:col-span-2">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              应用私钥（RSA2） {view?.alipay.private_key_configured && <span className="text-emerald-600">✓ 已配置（私钥不回显）</span>}
            </span>
            <textarea
              value={form.alipay_private_key}
              onChange={(e) => setForm({ ...form, alipay_private_key: e.target.value })}
              placeholder="粘贴应用私钥（可带或不带 BEGIN/END 头尾，留空不修改）"
              rows={3}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs outline-none focus:border-emerald-400"
            />
          </label>
          <label className="block md:col-span-2">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              支付宝公钥 {view?.alipay.public_key_configured && <span className="text-emerald-600">✓ 已配置（公钥不回显）</span>}
            </span>
            <textarea
              value={form.alipay_public_key}
              onChange={(e) => setForm({ ...form, alipay_public_key: e.target.value })}
              placeholder="粘贴支付宝公钥（留空不修改）"
              rows={3}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs outline-none focus:border-emerald-400"
            />
          </label>
        </div>
        <button
          onClick={() => void saveKeys()}
          disabled={saving}
          className="mt-4 h-10 rounded-lg bg-emerald-500 px-5 text-sm font-medium text-white transition hover:bg-emerald-600 disabled:opacity-50"
        >
          {saving ? '保存中…' : '保存支付宝配置'}
        </button>
        <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-700">
          连通性说明：配置齐备后用户端自动启用支付宝一键登录。
        </p>
      </section>
      )}

      {/* 实名核验（阿里云市场 身份证二要素） */}
      {tab === 'realname' && (
      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs leading-relaxed text-emerald-700">
          <span className="mt-0.5 shrink-0 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-white">优先</span>
          <span>
            实名核验在 <b className="mx-0.5">AppCode + 调用地址 齐备后自动启用</b>。
            用户在「我的 → 实名认证」填写姓名+身份证号后，直接调阿里云市场「身份证二要素」核验一致性，通过即标记实名。
          </span>
        </div>
        <h2 className="mb-1 text-base font-bold text-slate-900">实名核验（身份证二要素）</h2>
        <p className="mb-4 text-xs text-slate-500">
          配置就绪度：
          {view?.realname.ready ? (
            <span className="ml-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-600">已配置（核验已启用）</span>
          ) : (
            <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-500">未配置</span>
          )}
        </p>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              AppCode {view?.realname.appcode_configured && <span className="text-emerald-600">✓ 已配置（不回显）</span>}
            </label>
            <input
              value={form.realname_appcode}
              onChange={(e) => setForm((f) => ({ ...f, realname_appcode: e.target.value }))}
              placeholder={view?.realname.appcode_configured ? '已配置，输入新值覆盖' : '阿里云市场 AppCode'}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              调用地址（host + path）{view?.realname.api_url_configured && <span className="text-emerald-600">（当前：{view.realname.api_url}）</span>}
            </label>
            <input
              value={form.realname_api_url}
              onChange={(e) => setForm((f) => ({ ...f, realname_api_url: e.target.value }))}
              placeholder={view?.realname.api_url_configured ? '已配置，输入新值覆盖' : 'https://…（阿里云市场控制台「开发配置」页复制）'}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
            />
          </div>
        </div>
        <button
          onClick={() => void saveKeys()}
          disabled={saving}
          className="mt-4 h-10 rounded-lg bg-emerald-500 px-5 text-sm font-medium text-white transition hover:bg-emerald-600 disabled:opacity-50"
        >
          {saving ? '保存中…' : '保存实名核验配置'}
        </button>
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
          说明：核验采用 <code className="font-mono">GET {`{调用地址}?name=姓名&idcard=身份证号`}</code>，请求头
          <code className="font-mono">Authorization: APPCODE {'{AppCode}'}</code>。仅用于「姓名与身份证号是否一致」的校验，
          通过后保存实名信息（展示层脱敏为「张*」），不会保存明文身份证号到前端。
        </p>
      </section>
      )}

      {/* 高德连通性测试 */}
      {tab === 'amap' && (
      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-4 text-base font-bold text-slate-900">高德连通性测试</h2>
        <div className="space-y-4">
          <div>
            <div className="flex gap-2">
              <input
                value={geoAddress}
                onChange={(e) => setGeoAddress(e.target.value)}
                placeholder="地址解析，如：杭州市西湖区断桥"
                className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
              />
              <button
                onClick={() => void testGeocode()}
                className="h-10 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 transition hover:bg-slate-50"
              >
                解析
              </button>
            </div>
            {geoResult && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{geoResult}</pre>}
          </div>
          <div>
            <div className="flex gap-2">
              <input
                value={poiKeyword}
                onChange={(e) => setPoiKeyword(e.target.value)}
                placeholder="POI 关键词，如：西湖"
                className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
              />
              <input
                value={poiCity}
                onChange={(e) => setPoiCity(e.target.value)}
                placeholder="城市（可选）"
                className="h-10 w-28 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
              />
              <button
                onClick={() => void testPoi()}
                className="h-10 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 transition hover:bg-slate-50"
              >
                搜索
              </button>
            </div>
            {poiResult && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{poiResult}</pre>}
          </div>
        </div>
      </section>
      )}

      {/* 修改密码 */}
      {tab === 'account' && (
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-4 text-base font-bold text-slate-900">修改管理员密码</h2>
        {pwdMsg && (
          <div
            className={`mb-3 rounded-xl px-4 py-3 text-sm ${pwdMsg.ok ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}
          >
            {pwdMsg.text}
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <input
            type="password"
            value={pwd.old_password}
            onChange={(e) => setPwd((p) => ({ ...p, old_password: e.target.value }))}
            placeholder="当前密码"
            className="h-10 w-48 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
          />
          <input
            type="password"
            value={pwd.new_password}
            onChange={(e) => setPwd((p) => ({ ...p, new_password: e.target.value }))}
            placeholder="新密码（至少 6 位）"
            className="h-10 w-48 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-emerald-400"
          />
          <button
            onClick={() => void changePassword()}
            disabled={pwdSaving || !pwd.old_password || pwd.new_password.length < 6}
            className="h-10 rounded-lg bg-slate-800 px-5 text-sm font-medium text-white transition hover:bg-slate-700 disabled:opacity-50"
          >
            {pwdSaving ? '提交中…' : '修改密码'}
          </button>
        </div>
      </section>
      )}
    </div>
  );
}
