'use client';

import { useEffect, useState } from 'react';
import { Clock, MapPin, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { SafetyConfirmSheet } from '@/components/legal/safety-confirm-sheet';
import { joinTrip, ApiError } from '@/lib/api';
import { formatDateTimeCN } from '@/lib/geo';
import { chinaTodayStr } from '@/lib/date';
import { useAuthConfig } from '@/hooks/use-auth-config';
import type { CurrentUser, TripSummary } from '@/lib/types';

interface JoinTripSheetProps {
  open: boolean;
  trip: TripSummary | null;
  poiName: string;
  user: CurrentUser | null;
  onClose: () => void;
  onJoined: (trip: TripSummary) => void;
  onRequireLogin: () => void;
  /** 提交被实名拦截时引导去完成认证 */
  onRequireRealname?: (reason: string) => void;
}

/** 参加旅行确认（首次参加需绑定手机号；实名认证要求由 realname_required 开关控制，本轮暂时关闭） */
export function JoinTripSheet({ open, trip, poiName, user, onClose, onJoined, onRequireLogin, onRequireRealname }: JoinTripSheetProps) {
  const authConfig = useAuthConfig();
  /** 实名认证要求开关：本轮暂时关闭（代码保留，realname_required=true 恢复拦截与引导） */
  const needRealname = authConfig?.realname_required === true;
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);

  useEffect(() => {
    if (open) setSafetyOpen(false);
  }, [open, trip?.id]);

  const needPhone = !!user && !user.phone;
  /** 已出发（北京时间自然日）/ 已满员：入口通常已不可达，这里再做一次前端兜底拦截 */
  const ended = !!trip && trip.depart_date < chinaTodayStr();
  const full = !!trip && trip.participant_count >= trip.max_people;
  const blocked = ended || full;

  /** 第一步：校验 → 弹出安全提醒确认 */
  const preSubmit = (): void => {
    if (!trip || blocked) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    if (needRealname && !user.real_name_verified) {
      onClose();
      onRequireRealname?.('参加旅行需要先完成实名认证');
      return;
    }
    if (needPhone && !/^1\d{10}$/.test(phone.trim())) {
      toast.error('请填写正确的 11 位手机号，方便同行搭子联系你');
      return;
    }
    setSafetyOpen(true);
  };

  /** 第二步：安全提醒确认后正式提交（携带 confirmed_safety） */
  const submit = async (): Promise<void> => {
    if (!trip || !user) return;
    setSubmitting(true);
    try {
      const res = await joinTrip(trip.id, { phone: needPhone ? phone.trim() : null, confirmed_safety: true });
      toast.success(res.already_joined ? '你已经在队伍里啦' : '已上车，等着一起出发吧！');
      onJoined(res.trip);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireLogin();
      } else if (err instanceof ApiError && err.code === 'REALNAME_REQUIRED') {
        onClose();
        onRequireRealname?.('参加旅行需要先完成实名认证');
      } else {
        toast.error(err instanceof Error ? err.message : '参加失败');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="参加旅行" size="auto">
      <div className="flex flex-col gap-4 px-5 pb-6 pt-2">
        {trip && (
          <div className="rounded-2xl bg-white p-4">
            <p className="text-sm font-bold text-ink">{poiName}</p>
            <p className="mt-0.5 text-xs text-ink-soft">
              {trip.depart_date} 出发 · 已有 {trip.participant_count}/{trip.max_people} 人
            </p>
            {(trip.gather_place_name || trip.gather_at) && (
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-cream px-3 py-2 text-[11px] font-semibold text-ink">
                {trip.gather_place_name && (
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <MapPin className="h-3 w-3 shrink-0 text-coral" />
                    <span className="truncate">{trip.gather_place_name}</span>
                  </span>
                )}
                {trip.gather_at && (
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <Clock className="h-3 w-3 text-sky" />
                    {formatDateTimeCN(trip.gather_at)} 集合
                  </span>
                )}
              </p>
            )}
            {trip.note && <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">「{trip.note}」</p>}
          </div>
        )}

        {needPhone && (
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
        )}

        {blocked && (
          <p className="rounded-2xl bg-coral/10 px-4 py-3 text-[13px] font-semibold text-coral">
            {ended ? '该行程已出发，报名已截止' : '该行程已满员，暂时无法加入'}
          </p>
        )}

        <button
          type="button"
          onClick={preSubmit}
          disabled={submitting || blocked}
          className="h-12 rounded-full bg-gradient-to-r from-mint to-mint-deep text-[15px] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition active:scale-[0.97] disabled:opacity-50"
        >
          {blocked
            ? ended
              ? '已结束'
              : '已满员'
            : submitting
              ? '加入中…'
              : needRealname && user && !user.real_name_verified
                ? '去实名认证'
                : user
                  ? '确认参加'
                  : '登录后参加'}
        </button>
      </div>

      {/* 提交前安全提醒确认：确认后才真正参加 */}
      <SafetyConfirmSheet
        open={safetyOpen}
        action="join"
        onConfirm={() => {
          setSafetyOpen(false);
          void submit();
        }}
        onCancel={() => setSafetyOpen(false)}
      />
    </BottomSheet>
  );
}
