'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { updateProfile } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { CurrentUser } from '@/lib/types';

const GENDER_OPTIONS: Array<{ key: string; label: string; emoji: string }> = [
  { key: 'male', label: '男生', emoji: '👦' },
  { key: 'female', label: '女生', emoji: '👧' },
  { key: 'secret', label: '保密', emoji: '🙊' },
];

/** 编辑个人资料：昵称 / 个性签名 / 性别 / 地区 */
export function ProfileSheet(props: {
  open: boolean;
  user: CurrentUser;
  onClose: () => void;
  onSaved: (user: CurrentUser) => void;
}) {
  const [nickname, setNickname] = useState(props.user.nickname);
  const [bio, setBio] = useState(props.user.bio ?? '');
  const [gender, setGender] = useState(props.user.gender ?? '');
  const [region, setRegion] = useState(props.user.region ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (props.open) {
      setNickname(props.user.nickname);
      setBio(props.user.bio ?? '');
      setGender(props.user.gender ?? '');
      setRegion(props.user.region ?? '');
    }
  }, [props.open, props.user]);

  const save = async (): Promise<void> => {
    const nick = nickname.trim();
    if (!nick || nick.length > 24) {
      toast.error('昵称需为 1-24 个字符');
      return;
    }
    if (bio.length > 140) {
      toast.error('个性签名最多 140 字');
      return;
    }
    setSaving(true);
    try {
      const res = await updateProfile({ nickname: nick, bio, gender, region: region.trim() });
      props.onSaved(res.user);
      toast.success('资料已更新');
      props.onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={props.open} onClose={props.onClose} title="编辑资料" size="auto">
      <div className="space-y-4 px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-2">
        <div>
          <label className="mb-1.5 block text-xs font-bold text-ink-soft">昵称</label>
          <input
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={24}
            placeholder="1-24 个字符"
            className="h-11 w-full rounded-xl border border-ink/10 bg-cream/60 px-3.5 text-sm font-semibold text-ink outline-none transition focus:border-mint"
          />
        </div>
        <div>
          <label className="mb-1.5 flex items-center justify-between text-xs font-bold text-ink-soft">
            个性签名
            <span className="font-normal text-ink-soft/60">{bio.length}/140</span>
          </label>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={140}
            rows={3}
            placeholder="写一句话介绍自己，让同路人更了解你"
            className="w-full resize-none rounded-xl border border-ink/10 bg-cream/60 px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-mint"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-bold text-ink-soft">性别</label>
          <div className="flex gap-2">
            {GENDER_OPTIONS.map((g) => (
              <button
                key={g.key}
                type="button"
                onClick={() => setGender((prev) => (prev === g.key ? '' : g.key))}
                className={cn(
                  'tap-highlight-none h-10 flex-1 rounded-xl text-sm font-bold transition active:scale-95',
                  gender === g.key ? 'bg-mint text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)]' : 'bg-ink/[0.05] text-ink-soft',
                )}
              >
                {g.emoji} {g.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-bold text-ink-soft">地区（选填）</label>
          <input
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            maxLength={32}
            placeholder="如：浙江杭州"
            className="h-11 w-full rounded-xl border border-ink/10 bg-cream/60 px-3.5 text-sm font-semibold text-ink outline-none transition focus:border-mint"
          />
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="tap-highlight-none h-12 w-full rounded-2xl bg-mint text-sm font-bold text-white shadow-[0_8px_20px_rgba(16,185,129,0.35)] transition active:scale-[0.98] disabled:opacity-60"
        >
          {saving ? '保存中…' : '保存'}
        </button>
      </div>
    </BottomSheet>
  );
}
