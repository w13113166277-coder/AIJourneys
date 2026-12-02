'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, Users, StickyNote, Phone, ShieldAlert, MapPin, ChevronRight, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { SafetyConfirmSheet } from '@/components/legal/safety-confirm-sheet';
import { GatherPointPicker, type GatherPoint } from '@/components/trip/gather-point-picker';
import { ChipPicker } from '@/components/common/chip-picker';
import { createTrip, ApiError } from '@/lib/api';
import { nextSaturday, toDateString } from '@/lib/geo';
import { chinaTodayStr } from '@/lib/date';
import { useAuthConfig } from '@/hooks/use-auth-config';
import type { CurrentUser, PoiCard, TripSummary } from '@/lib/types';

/** 出发日期 → 集合时间默认值（当天 09:00，datetime-local 格式） */
function defaultGatherTime(departDate: string): string {
  return departDate ? `${departDate}T09:00` : '';
}

/** 想说的话：预设短语多选，拼入 note */
const NOTE_PRESETS = ['费用 AA', '轻松慢节奏', '可拼车', '找拍照搭子', '美食探店', '带娃友好'];

/** 预算单选档位（元/人） */
const BUDGET_CHOICES = [
  { label: '不限', value: 'none' },
  { label: '¥100', value: '100' },
  { label: '¥300', value: '300' },
  { label: '¥500', value: '500' },
  { label: '¥1000', value: '1000' },
  { label: '自定义', value: 'custom' },
] as const;

interface CreateTripSheetProps {
  open: boolean;
  poi: PoiCard | null;
  user: CurrentUser | null;
  guideId?: number | null;
  onClose: () => void;
  onCreated: (trip: TripSummary, created: boolean) => void;
  onRequireLogin: () => void;
  /** 提交被实名拦截时引导去完成认证 */
  onRequireRealname?: (reason: string) => void;
}

/** 发起旅行：出发日期 + 人数上限 + 备注；首次发起绑定手机号；实名认证要求由 realname_required 开关控制（本轮暂时关闭） */
export function CreateTripSheet({ open, poi, user, guideId, onClose, onCreated, onRequireLogin, onRequireRealname }: CreateTripSheetProps) {
  const authConfig = useAuthConfig();
  /** 实名认证要求开关：本轮暂时关闭（代码保留，realname_required=true 恢复拦截与引导） */
  const needRealname = authConfig?.realname_required === true;
  const [departDate, setDepartDate] = useState('');
  const [maxPeople, setMaxPeople] = useState(4);
  const [noteChips, setNoteChips] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [budgetChoice, setBudgetChoice] = useState<string>('none');
  const [budgetText, setBudgetText] = useState('');
  const [phone, setPhone] = useState('');
  const [gatherPoint, setGatherPoint] = useState<GatherPoint | null>(null);
  const [gatherTime, setGatherTime] = useState('');
  const [gatherTouched, setGatherTouched] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);

  useEffect(() => {
    if (open) {
      const depart = toDateString(nextSaturday());
      setDepartDate(depart);
      setMaxPeople(4);
      setNoteChips([]);
      setNote('');
      setBudgetChoice('none');
      setBudgetText('');
      setPhone(user?.phone ?? '');
      setGatherPoint(null);
      setGatherTime(defaultGatherTime(depart));
      setGatherTouched(false);
      setPickerOpen(false);
      setSafetyOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 手机号仅在打开时读取一次（默认带入已绑定手机号）
  }, [open, poi?.id]);

  /** 出发日期变化时，集合时间默认联动（用户手动改过则不覆盖） */
  const changeDepartDate = (value: string): void => {
    setDepartDate(value);
    if (!gatherTouched) setGatherTime(defaultGatherTime(value));
  };

  /** 出发日期快捷单选：明天 / 本周六 / 下周六（同日去重） */
  const dateChips = useMemo(() => {
    const tmr = new Date();
    tmr.setDate(tmr.getDate() + 1);
    const sat = nextSaturday();
    const sat2 = new Date(sat);
    sat2.setDate(sat.getDate() + 7);
    const seen = new Set<string>();
    const list: { label: string; value: string }[] = [];
    for (const [label, d] of [['明天', tmr], ['本周六', sat], ['下周六', sat2]] as const) {
      const value = toDateString(d);
      if (!seen.has(value)) {
        seen.add(value);
        list.push({ label, value });
      }
    }
    return list;
  }, []);

  const bannedUntil = user?.create_trip_banned_until ?? null;
  const isBanned = !!bannedUntil && new Date(bannedUntil).getTime() > Date.now();

  /** 第一步：表单校验 → 弹出安全提醒确认 */
  const preSubmit = (): void => {
    if (!poi || !departDate) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    if (needRealname && !user.real_name_verified) {
      onClose();
      onRequireRealname?.('发起旅行需要先完成实名认证');
      return;
    }
    if (!/^1\d{10}$/.test(phone.trim())) {
      toast.error('请填写正确的 11 位手机号，方便搭子联系你');
      return;
    }
    if (!gatherPoint) {
      toast.error('请选择集合点，方便搭子汇合');
      return;
    }
    if (!gatherTime || Number.isNaN(new Date(gatherTime).getTime())) {
      toast.error('请选择集合时间');
      return;
    }
    setSafetyOpen(true);
  };

  /** 第二步：安全提醒确认后正式提交（携带 confirmed_safety 与集合信息） */
  const submit = async (): Promise<void> => {
    if (!poi || !departDate || !user || !gatherPoint || !gatherTime) return;
    const budgetNum =
      budgetChoice === 'none'
        ? null
        : budgetChoice === 'custom'
          ? budgetText.trim() === ''
            ? null
            : Math.round(Number(budgetText))
          : Number(budgetChoice);
    if (budgetNum != null && (!Number.isFinite(budgetNum) || budgetNum < 0)) {
      toast.error('请填写正确的预算金额');
      return;
    }
    const noteText = [...noteChips, note.trim()].filter(Boolean).join('；');
    setSubmitting(true);
    try {
      const res = await createTrip(poi.id, {
        depart_date: departDate,
        max_people: maxPeople,
        guide_id: guideId ?? null,
        note: noteText ? noteText.slice(0, 200) : null,
        phone: phone.trim(),
        confirmed_safety: true,
        budget: budgetNum,
        gather_place_name: gatherPoint.name,
        gather_lat: gatherPoint.lat,
        gather_lng: gatherPoint.lng,
        gather_at: new Date(gatherTime).toISOString(),
      });
      // 新建成功：不弹 toast（由父组件弹出成功/分享弹窗）；幂等命中同日旅行仅轻提示
      if (!res.created) toast('你已发起过同日的旅行，已为你打开');
      onCreated(res.trip, Boolean(res.created));
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireLogin();
      } else if (err instanceof ApiError && err.code === 'REALNAME_REQUIRED') {
        onClose();
        onRequireRealname?.('发起旅行需要先完成实名认证');
      } else if (err instanceof ApiError && err.code === 'TRIP_CREATE_BANNED') {
        toast.error(err.message);
      } else {
        toast.error(err instanceof Error ? err.message : '发起失败，请再试一次');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="发起旅行" size="auto">
      <div className="flex flex-col gap-4 px-5 pb-6 pt-2">
        {poi && (
          <div className="rounded-2xl bg-white p-4">
            <p className="text-sm font-bold text-ink">{poi.name}</p>
            <p className="mt-0.5 text-xs text-ink-soft">{poi.city}</p>
          </div>
        )}

        <div>
          <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <CalendarDays className="h-4 w-4 text-mint-deep" /> 出发日期
          </span>
          <ChipPicker
            options={dateChips.map((c) => c.label)}
            selected={dateChips.filter((c) => c.value === departDate).map((c) => c.label)}
            onChange={(next) => {
              const chip = dateChips.find((c) => c.label === next[0]);
              if (chip) changeDepartDate(chip.value);
            }}
          />
          <input
            type="date"
            value={departDate}
            min={chinaTodayStr()}
            onChange={(e) => changeDepartDate(e.target.value)}
            aria-label="出发日期"
            className="mt-2 h-12 w-full rounded-2xl bg-white px-4 text-[15px] text-ink outline-none ring-mint/30 transition focus:ring-2"
          />
        </div>

        {/* 集合点（必选，高德选点） */}
        <div>
          <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <MapPin className="h-4 w-4 text-coral" /> 集合点（必选）
          </span>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="flex min-h-[48px] w-full items-center gap-2 rounded-2xl bg-white px-4 py-3 text-left transition active:scale-[0.98]"
          >
            <span className={`min-w-0 flex-1 truncate text-[15px] ${gatherPoint ? 'font-semibold text-ink' : 'text-ink-soft/60'}`}>
              {gatherPoint ? gatherPoint.name : '搜索或地图选点，如：地铁站/景区门口'}
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-ink-soft" />
          </button>
        </div>

        {/* 集合时间（必选，默认联动出发日期 09:00） */}
        <label className="block">
          <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <Clock className="h-4 w-4 text-sky" /> 集合时间（必选）
          </span>
          <input
            type="datetime-local"
            value={gatherTime}
            onChange={(e) => {
              setGatherTime(e.target.value);
              setGatherTouched(true);
            }}
            className="h-12 w-full rounded-2xl bg-white px-4 text-[15px] text-ink outline-none ring-mint/30 transition focus:ring-2"
          />
        </label>

        <div>
          <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <Users className="h-4 w-4 text-mint-deep" /> 人数上限（含自己）
          </span>
          <div className="flex gap-2">
            {[2, 4, 6, 8, 10].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setMaxPeople(n)}
                className={
                  maxPeople === n
                    ? 'h-11 flex-1 rounded-2xl bg-mint text-sm font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                    : 'h-11 flex-1 rounded-2xl bg-white text-sm font-semibold text-ink-soft transition active:scale-95'
                }
              >
                {n} 人
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <StickyNote className="h-4 w-4 text-sun" /> 想说的话（点选即可，可不填）
          </span>
          <ChipPicker options={NOTE_PRESETS} selected={noteChips} onChange={setNoteChips} multiple />
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            rows={2}
            placeholder="补充其他想说的（可选）…"
            aria-label="想说的话补充"
            className="mt-2 w-full resize-none rounded-2xl bg-white px-4 py-3 text-[15px] text-ink outline-none ring-mint/30 transition focus:ring-2"
          />
        </div>

        <div>
          <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <Wallet className="h-4 w-4 text-mint-deep" /> 预算（元/人，可不填）
          </span>
          <ChipPicker
            options={BUDGET_CHOICES.map((c) => c.label)}
            selected={[BUDGET_CHOICES.find((c) => c.value === budgetChoice)?.label ?? '不限']}
            onChange={(next) => {
              const choice = BUDGET_CHOICES.find((c) => c.label === next[0]);
              setBudgetChoice(choice?.value ?? 'none');
            }}
          />
          {budgetChoice === 'custom' && (
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={budgetText}
              onChange={(e) => setBudgetText(e.target.value)}
              placeholder="预估人均花费，如 800"
              aria-label="自定义预算，单位元每人"
              className="mt-2 h-12 w-full rounded-2xl bg-white px-4 text-[15px] text-ink outline-none ring-mint/30 transition focus:ring-2"
            />
          )}
        </div>

        <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <Phone className="h-4 w-4 text-coral" /> 手机号（仅同行搭子可见）
            </span>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={11}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
              placeholder="11 位手机号"
              className="h-12 w-full rounded-2xl bg-white px-4 text-[15px] text-ink outline-none ring-mint/30 transition focus:ring-2"
            />
          </label>

        {isBanned && bannedUntil && (
          <div className="flex items-start gap-2 rounded-2xl bg-coral/10 px-4 py-3 text-[12px] leading-relaxed text-coral">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            因攻略评价积分变动，发起功能暂时受限，{new Date(bannedUntil).toLocaleDateString('zh-CN')} 后自动恢复。你仍可正常参加别人的旅行。
          </div>
        )}

        {needRealname && user && !user.real_name_verified && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onRequireRealname?.('发起旅行需要先完成实名认证');
            }}
            className="flex items-start gap-2 rounded-2xl bg-sky/10 px-4 py-3 text-left text-[12px] leading-relaxed text-sky transition active:scale-[0.98]"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            发起旅行需要先完成实名认证，点击去完成实名认证。
          </button>
        )}

        <button
          type="button"
          onClick={preSubmit}
          disabled={!departDate || !gatherPoint || !gatherTime || submitting || isBanned}
          className="mt-1 h-12 rounded-full bg-gradient-to-r from-mint to-mint-deep text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition active:scale-[0.97] disabled:opacity-50"
        >
          {submitting ? '发起中…' : isBanned ? '发起功能暂受限' : needRealname && user && !user.real_name_verified ? '去实名认证' : user ? '确认发起' : '登录后发起'}
        </button>
      </div>

      {/* 提交前安全提醒确认：确认后才真正发起 */}
      <SafetyConfirmSheet
        open={safetyOpen}
        action="create"
        onConfirm={() => {
          setSafetyOpen(false);
          void submit();
        }}
        onCancel={() => setSafetyOpen(false)}
      />

      {/* 集合点选择（高德搜索 + 地图选点） */}
      <GatherPointPicker
        open={pickerOpen}
        center={poi && poi.lat != null && poi.lng != null ? { lat: poi.lat, lng: poi.lng } : null}
        onSelect={(point) => setGatherPoint(point)}
        onClose={() => setPickerOpen(false)}
      />
    </BottomSheet>
  );
}
