'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Plus,
  ReceiptText,
  RefreshCw,
  Sparkles,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import {
  addChecklistItem as apiAddChecklistItem,
  addTripExpense,
  deleteChecklistItem as apiDeleteChecklistItem,
  deleteTripExpense,
  fetchChecklist,
  fetchTripBill,
  fetchTripBudget,
  fetchTripFairness,
  generateAiChecklist,
  searchPoiCandidates,
  setTripDeparture,
  toggleChecklistItem as apiToggleChecklistItem,
  updateTripBudget,
  type AaSettlementMember,
  type ChecklistItem,
  type TripBill,
  type TripExpense,
  type TripFairness,
} from '@/lib/api';
import { ApiError } from '@/lib/api';
import type { PoiCandidate } from '@/lib/types';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { getCurrentPositionGcj } from '@/lib/native-location';
import { UserAvatar } from '@/components/user/user-avatar';

type ToolTab = 'bill' | 'checklist' | 'budget' | 'fairness';

interface TripToolsProps {
  tripId: number;
  /** 当前登录用户 id（参与者校验由后端保证） */
  currentUserId: number;
  /** 发起时填写的预算（TripSummary.budget） */
  initialBudget?: number | null;
  initialTab?: ToolTab;
}

/* ============================== AA 账单 ============================== */

/** 记一笔：常见费用名称预设（点选填充，也可自定义） */
const EXPENSE_PRESETS = ['晚餐', '门票', '打车', '住宿', '交通', '零食', '咖啡', '购物'];

function BillPanel({ tripId, currentUserId, bill, onReload }: {
  tripId: number;
  currentUserId: number;
  bill: TripBill | null;
  onReload: () => void;
}) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [payerId, setPayerId] = useState<number>(currentUserId);
  const [splitType, setSplitType] = useState<'all' | 'custom'>('all');
  const [memberIds, setMemberIds] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const participants = bill?.participants ?? [];
  const expenses = bill?.expenses ?? [];
  const settlement = bill?.settlement;

  const toggleMember = useCallback((id: number) => {
    setMemberIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const onAdd = async (): Promise<void> => {
    const amt = Number(amount);
    if (!title.trim()) {
      toast.error('请填写费用名称');
      return;
    }
    if (!Number.isInteger(amt) || amt <= 0) {
      toast.error('金额需为大于 0 的整数元');
      return;
    }
    if (splitType === 'custom' && memberIds.length === 0) {
      toast.error('请至少选择一位分摊人');
      return;
    }
    setSubmitting(true);
    try {
      await addTripExpense(tripId, {
        title: title.trim(),
        amount: amt,
        payer_id: payerId,
        split_type: splitType,
        member_ids: splitType === 'custom' ? memberIds : undefined,
      });
      setTitle('');
      setAmount('');
      setSplitType('all');
      setMemberIds([]);
      toast.success('费用已记录');
      onReload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : '添加失败');
    } finally {
      setSubmitting(false);
    }
  };

  const onDelete = async (expenseId: number): Promise<void> => {
    if (!window.confirm('确定删除这笔费用吗？')) return;
    try {
      await deleteTripExpense(tripId, expenseId);
      toast.success('已删除');
      onReload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : '删除失败');
    }
  };

  return (
    <div className="space-y-4">
      {/* 结算总览 */}
      <div className="rounded-2xl bg-gradient-to-br from-mint/15 to-sky/10 p-4">
        <p className="text-[11px] font-semibold text-ink-soft">总支出</p>
        <p className="mt-0.5 text-2xl font-extrabold text-mint-deep">
          ¥{settlement?.total ?? 0}
          <span className="ml-2 text-xs font-medium text-ink-soft">
            {participants.length > 0 ? `人均约 ¥${Math.round((settlement?.total ?? 0) / participants.length)}` : ''}
          </span>
        </p>
        {settlement && settlement.members.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {settlement.members.map((m: AaSettlementMember) => (
              <div key={m.user_id} className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ink">
                  {m.name}
                  {m.user_id === currentUserId && <span className="ml-1 text-mint-deep">（我）</span>}
                </span>
                <span className="text-ink-soft">
                  已付 ¥{m.paid} · 应付 ¥{m.share}
                </span>
                <span
                  className={cn(
                    'w-20 text-right font-bold',
                    m.balance > 0 ? 'text-mint-deep' : m.balance < 0 ? 'text-coral' : 'text-ink-soft',
                  )}
                >
                  {m.balance > 0 ? `应收 ¥${m.balance}` : m.balance < 0 ? `应付 ¥${-m.balance}` : '已结清'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 添加费用 */}
      <div className="space-y-2.5 rounded-2xl bg-white p-4">
        <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
          <Plus className="h-4 w-4 text-mint-deep" /> 记一笔
        </p>
        <div className="flex flex-wrap gap-2">
          {EXPENSE_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setTitle(p)}
              className={
                title === p
                  ? 'h-9 min-w-[52px] flex-1 rounded-xl bg-mint text-xs font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                  : 'h-9 min-w-[52px] flex-1 rounded-xl bg-ink/[0.05] text-xs font-semibold text-ink-soft transition active:scale-95'
              }
            >
              {p}
            </button>
          ))}
        </div>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={64}
          placeholder="或自定义费用名称…"
          aria-label="费用名称"
          className="h-10 w-full rounded-xl border border-ink/10 px-3 text-sm outline-none focus:border-mint"
        />
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-soft">¥</span>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
            inputMode="numeric"
            placeholder="金额（整数元）"
            aria-label="金额"
            className="h-10 w-full rounded-xl border border-ink/10 pl-7 pr-3 text-sm outline-none focus:border-mint"
          />
        </div>
        <div>
          <span className="mb-1.5 block text-[13px] font-semibold text-ink">谁付款</span>
          <div className="flex flex-wrap gap-2">
            {participants.map((p) => (
              <button
                key={p.user_id}
                type="button"
                onClick={() => setPayerId(p.user_id)}
                className={
                  payerId === p.user_id
                    ? 'h-9 min-w-[56px] flex-1 rounded-xl bg-mint text-xs font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition active:scale-95'
                    : 'h-9 min-w-[56px] flex-1 rounded-xl bg-ink/[0.05] text-xs font-semibold text-ink-soft transition active:scale-95'
                }
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSplitType('all')}
            className={cn(
              'flex-1 rounded-xl border px-2 py-1.5 text-xs font-bold transition',
              splitType === 'all' ? 'border-mint bg-mint/10 text-mint-deep' : 'border-ink/10 text-ink-soft',
            )}
          >
            <Users className="mr-1 inline h-3.5 w-3.5" />全员均摊
          </button>
          <button
            type="button"
            onClick={() => setSplitType('custom')}
            className={cn(
              'flex-1 rounded-xl border px-2 py-1.5 text-xs font-bold transition',
              splitType === 'custom' ? 'border-mint bg-mint/10 text-mint-deep' : 'border-ink/10 text-ink-soft',
            )}
          >
            <CheckSquare className="mr-1 inline h-3.5 w-3.5" />指定分摊
          </button>
        </div>
        {splitType === 'custom' && (
          <div className="flex flex-wrap gap-1.5">
            {participants.map((p) => {
              const active = memberIds.includes(p.user_id);
              return (
                <button
                  key={p.user_id}
                  type="button"
                  onClick={() => toggleMember(p.user_id)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                    active ? 'border-mint bg-mint/15 text-mint-deep' : 'border-ink/10 text-ink-soft',
                  )}
                >
                  {active && <Check className="mr-0.5 inline h-3 w-3" />}
                  {p.name}
                </button>
              );
            })}
          </div>
        )}
        <button
          type="button"
          onClick={() => void onAdd()}
          disabled={submitting}
          className="h-10 w-full rounded-full bg-mint text-sm font-bold text-white transition active:scale-[0.98] disabled:opacity-50"
        >
          {submitting ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : '添加费用'}
        </button>
      </div>

      {/* 费用明细 */}
      <div className="space-y-2">
        <p className="px-1 text-xs font-bold text-ink-soft">费用明细（{expenses.length}）</p>
        {expenses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink/15 py-8 text-center">
            <ReceiptText className="mx-auto mb-1.5 h-7 w-7 text-ink/20" />
            <p className="text-xs text-ink-soft">还没有费用记录，一起记账吧</p>
          </div>
        ) : (
          expenses.map((e: TripExpense) => (
            <div key={e.id} className="flex items-center gap-2 rounded-2xl bg-white px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink">{e.title}</p>
                <p className="mt-0.5 text-[11px] text-ink-soft">
                  {e.payer_name} 垫付 · {e.split_type === 'all' ? '全员均摊' : `${e.member_ids.length} 人分摊`}
                </p>
              </div>
              <span className="shrink-0 text-sm font-extrabold text-mint-deep">¥{e.amount}</span>
              <button
                type="button"
                onClick={() => void onDelete(e.id)}
                aria-label={`删除费用 ${e.title}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-soft transition active:scale-95 hover:text-coral"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ============================== 物品清单 ============================== */

const CHECKLIST_CATEGORY_EMOJI: Record<string, string> = {
  证件财物: '🪪',
  电子设备: '🔌',
  衣物: '👕',
  药品: '💊',
  其他: '🎒',
};

function ChecklistPanel({ tripId }: { tripId: number }) {
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);

  const load = useCallback(async (init = false) => {
    try {
      const res = await fetchChecklist(tripId, init);
      setItems(res.items);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    void load(true);
  }, [load]);

  const groups = useMemo(() => {
    const map = new Map<string, ChecklistItem[]>();
    for (const item of items) {
      const arr = map.get(item.category) ?? [];
      arr.push(item);
      map.set(item.category, arr);
    }
    return [...map.entries()];
  }, [items]);

  const done = items.filter((i) => i.checked).length;

  const onToggle = async (item: ChecklistItem): Promise<void> => {
    // 乐观更新
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, checked: !x.checked } : x)));
    try {
      const res = await apiToggleChecklistItem(tripId, item.id, !item.checked);
      setItems(res.items);
    } catch (err) {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, checked: item.checked } : x)));
      toast.error(err instanceof ApiError ? err.message : '操作失败');
    }
  };

  const onAdd = async (): Promise<void> => {
    if (!name.trim()) return;
    setAdding(true);
    try {
      await apiAddChecklistItem(tripId, name.trim());
      setName('');
      await load(false);
      toast.success('已加入清单');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : '添加失败');
    } finally {
      setAdding(false);
    }
  };

  const onDelete = async (item: ChecklistItem): Promise<void> => {
    try {
      const res = await apiDeleteChecklistItem(tripId, item.id);
      setItems(res.items);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : '删除失败');
    }
  };

  const onAiGenerate = async (): Promise<void> => {
    if (aiGenerating) return;
    setAiGenerating(true);
    try {
      const res = await generateAiChecklist(tripId);
      setItems(res.items);
      toast.success(res.added > 0 ? `AI 为你添加了 ${res.added} 项专属物品 ✨` : '清单已包含这些物品，无需重复添加');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'AI 清单生成失败，请稍后重试');
    } finally {
      setAiGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-mint" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-ink-soft">清单加载失败</p>
        <button
          type="button"
          onClick={() => void load(true)}
          className="mt-2 rounded-full bg-mint/15 px-4 py-1.5 text-xs font-bold text-mint-deep"
        >
          重新加载
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-mint/10 px-4 py-3">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-ink">
          <span>共享物品清单</span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onAiGenerate()}
              disabled={aiGenerating}
              className="flex h-7 items-center gap-1 rounded-full bg-white px-2.5 text-[11px] font-bold text-mint-deep shadow-sm transition active:scale-95 disabled:opacity-50"
            >
              {aiGenerating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
              {aiGenerating ? '生成中…' : 'AI 生成'}
            </button>
            <span className="text-mint-deep">{done}/{items.length} 已准备</span>
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
          <div
            className="h-full rounded-full bg-mint transition-all duration-500"
            style={{ width: `${items.length === 0 ? 0 : Math.round((done / items.length) * 100)}%` }}
          />
        </div>
      </div>

      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void onAdd();
          }}
          maxLength={64}
          placeholder="添加自定义物品"
          aria-label="自定义物品名称"
          className="h-10 flex-1 rounded-xl border border-ink/10 px-3 text-sm outline-none focus:border-mint"
        />
        <button
          type="button"
          onClick={() => void onAdd()}
          disabled={adding || !name.trim()}
          aria-label="添加物品"
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint text-white transition active:scale-95 disabled:opacity-40"
        >
          {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-5 w-5" />}
        </button>
      </div>

      {groups.map(([category, list]) => (
        <div key={category}>
          <p className="mb-1.5 px-1 text-[11px] font-bold text-ink-soft">
            {CHECKLIST_CATEGORY_EMOJI[category] ?? '🎒'} {category}
          </p>
          <div className="space-y-1.5">
            {list.map((item) => (
              <div key={item.id} className="group flex items-center gap-2.5 rounded-2xl bg-white px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => void onToggle(item)}
                  aria-label={item.checked ? `取消勾选 ${item.name}` : `勾选 ${item.name}`}
                  aria-pressed={item.checked}
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition',
                    item.checked ? 'border-mint bg-mint text-white' : 'border-ink/20 text-transparent',
                  )}
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <span className={cn('flex-1 text-sm', item.checked ? 'text-ink-soft line-through' : 'font-medium text-ink')}>
                  {item.name}
                  {item.source === 'template' && (
                    <span className="ml-1.5 rounded-full bg-ink/[0.05] px-1.5 py-px text-[9px] text-ink-soft">模板</span>
                  )}
                </span>
                {item.source === 'custom' && (
                  <button
                    type="button"
                    onClick={() => void onDelete(item)}
                    aria-label={`删除物品 ${item.name}`}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-ink-soft transition hover:text-coral"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ============================== 预算 ============================== */

function BudgetPanel({ tripId, initialBudget }: { tripId: number; initialBudget?: number | null }) {
  const [budget, setBudget] = useState<string>(initialBudget != null ? String(initialBudget) : '');
  const [actual, setActual] = useState<string>('');
  const [savedBudget, setSavedBudget] = useState<number | null>(initialBudget ?? null);
  const [savedActual, setSavedActual] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchTripBudget(tripId)
      .then((res) => {
        if (cancelled) return;
        setSavedBudget(res.budget);
        setSavedActual(res.actual_cost);
        setBudget(res.budget != null ? String(res.budget) : '');
        setActual(res.actual_cost != null ? String(res.actual_cost) : '');
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [tripId]);

  const onSave = async (): Promise<void> => {
    const b = budget.trim() === '' ? null : Number(budget);
    const a = actual.trim() === '' ? null : Number(actual);
    if ((b != null && (!Number.isInteger(b) || b < 0)) || (a != null && (!Number.isInteger(a) || a < 0))) {
      toast.error('金额需为非负整数');
      return;
    }
    setSaving(true);
    try {
      const res = await updateTripBudget(tripId, { budget: b, actual_cost: a });
      setSavedBudget(res.budget);
      setSavedActual(res.actual_cost);
      toast.success('预算已保存');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const diff = savedBudget != null && savedActual != null ? savedBudget - savedActual : null;
  const usagePct = savedBudget != null && savedBudget > 0 && savedActual != null
    ? Math.min(100, Math.round((savedActual / savedBudget) * 100))
    : null;

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl bg-white p-4">
        <label className="block">
          <span className="mb-1 flex items-center gap-1 text-xs font-bold text-ink-soft">
            <Wallet className="h-3.5 w-3.5" /> 预算总额（元，全体共享）
          </span>
          <input
            value={budget}
            onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ''))}
            inputMode="numeric"
            placeholder="发起时未填可在此补充，如 3000"
            aria-label="预算总额"
            className="h-10 w-full rounded-xl border border-ink/10 px-3 text-sm outline-none focus:border-mint"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-ink-soft">实际花费（元，可出行后补录）</span>
          <input
            value={actual}
            onChange={(e) => setActual(e.target.value.replace(/[^\d]/g, ''))}
            inputMode="numeric"
            placeholder="如 2650"
            aria-label="实际花费"
            className="h-10 w-full rounded-xl border border-ink/10 px-3 text-sm outline-none focus:border-mint"
          />
        </label>
        <button
          type="button"
          onClick={() => void onSave()}
          disabled={saving}
          className="h-10 w-full rounded-full bg-mint text-sm font-bold text-white transition active:scale-[0.98] disabled:opacity-50"
        >
          {saving ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : '保存预算'}
        </button>
      </div>

      {(savedBudget != null || savedActual != null) && (
        <div className="rounded-2xl bg-gradient-to-br from-sun/15 to-cream p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold text-ink-soft">预算使用情况</span>
            {savedBudget != null && <span className="text-sm font-extrabold text-ink">¥{savedActual ?? 0} / ¥{savedBudget}</span>}
          </div>
          {usagePct != null && (
            <>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-500',
                    (diff ?? 0) >= 0 ? 'bg-mint' : 'bg-coral',
                  )}
                  style={{ width: `${usagePct}%` }}
                />
              </div>
              <p className={cn('mt-2 text-center text-xs font-bold', (diff ?? 0) >= 0 ? 'text-mint-deep' : 'text-coral')}>
                {diff != null && diff >= 0
                  ? `还剩 ¥${diff}，控制得不错 👍`
                  : `已超支 ¥${Math.abs(diff ?? 0)}，注意花费`}
              </p>
            </>
          )}
          {savedBudget == null && savedActual != null && (
            <p className="mt-2 text-center text-xs text-ink-soft">已记录实际花费 ¥{savedActual}，补充预算后可对比</p>
          )}
          <p className="mt-2 text-center text-[10px] text-ink-soft">AA 账单的明细分摊在「账单」页，预算为整体参考</p>
        </div>
      )}
    </div>
  );
}

/* ============================== 公平会合点 ============================== */

function FairnessPanel({ tripId, currentUserId }: { tripId: number; currentUserId: number }) {
  const [data, setData] = useState<TripFairness | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [candidates, setCandidates] = useState<PoiCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setData(await fetchTripFairness(tripId));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setCandidates([]);
      return;
    }
    const t = setTimeout(() => {
      setSearching(true);
      searchPoiCandidates(q)
        .then((res) => setCandidates(res.results))
        .catch(() => setCandidates([]))
        .finally(() => setSearching(false));
    }, 350);
    return () => clearTimeout(t);
  }, [query]);

  const me = data?.members.find((m) => m.user_id === currentUserId);

  const savePoint = async (point: { place_name: string; lat: number; lng: number } | null): Promise<void> => {
    setSaving(true);
    try {
      await setTripDeparture(tripId, point);
      setPickerOpen(false);
      setQuery('');
      setCandidates([]);
      toast.success(point ? '出发点已设置' : '出发点已清空');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '设置失败');
    } finally {
      setSaving(false);
    }
  };

  const useMyLocation = async (): Promise<void> => {
    try {
      const gcj = await getCurrentPositionGcj();
      await savePoint({ place_name: '我的位置', lat: gcj.lat, lng: gcj.lng });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '定位失败，请搜索选择出发点');
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-soft">
        <Loader2 className="h-4 w-4 animate-spin" /> 正在计算各成员路线耗时…
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-ink-soft">加载失败</p>
        <button type="button" onClick={() => void load()} className="mt-2 text-xs font-bold text-mint-deep">
          重试
        </button>
      </div>
    );
  }

  const { summary } = data;
  const verdictStyle =
    summary.verdict === 'fair'
      ? 'bg-mint/10 text-mint-deep'
      : summary.verdict === 'ok'
        ? 'bg-sun/15 text-amber-700'
        : summary.verdict === 'unfair'
          ? 'bg-coral/10 text-coral'
          : 'bg-ink/[0.05] text-ink-soft';

  return (
    <div className="space-y-3">
      {/* 集合点 */}
      <div className="rounded-2xl bg-white p-3 shadow-sm shadow-ink/[0.04]">
        <p className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
          <MapPin className="h-4 w-4 text-mint-deep" />
          {data.gather.place_name ?? '未设置集合点'}
        </p>
        {data.gather.at && (
          <p className="mt-1 text-[11px] text-ink-soft">
            集合时间：{new Date(data.gather.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
      </div>

      {/* 公平性结论 */}
      <div className={cn('rounded-2xl p-3', verdictStyle)}>
        {summary.computed >= 2 ? (
          <>
            <p className="text-[13px] font-bold">
              {summary.verdict === 'fair' ? '✅ 会合点很公平' : summary.verdict === 'ok' ? '👌 基本公平' : '⚠️ 会合点不够公平'}
              <span className="ml-1.5 text-[11px] font-semibold opacity-80">
                最快 {summary.min_min} 分钟 · 最慢 {summary.max_min} 分钟 · 平均 {summary.avg_min} 分钟
              </span>
            </p>
            <p className="mt-1 text-[12px] leading-relaxed">{summary.suggestion}</p>
          </>
        ) : (
          <p className="text-[12px] leading-relaxed">{summary.suggestion}</p>
        )}
      </div>

      {/* 我的出发点 */}
      <div className="rounded-2xl bg-white p-3 shadow-sm shadow-ink/[0.04]">
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 flex-1 truncate text-[13px] font-bold text-ink">
            <Navigation className="mr-1 inline h-3.5 w-3.5 text-sky" />
            我的出发点：{me?.departure?.name ?? '未设置'}
          </p>
          <div className="flex shrink-0 gap-1.5">
            {me?.departure && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void savePoint(null)}
                className="rounded-full bg-ink/[0.05] px-2.5 py-1 text-[11px] font-bold text-ink-soft transition active:scale-95"
              >
                清空
              </button>
            )}
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="rounded-full bg-mint/10 px-2.5 py-1 text-[11px] font-bold text-mint-deep transition active:scale-95"
            >
              {me?.departure ? '更换' : '设置'}
            </button>
          </div>
        </div>
        {pickerOpen && (
          <div className="mt-2.5 border-t border-ink/[0.06] pt-2.5">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索出发点（小区/地铁站/学校…）"
              className="h-9 w-full rounded-full bg-ink/[0.05] px-3.5 text-[13px] text-ink outline-none placeholder:text-ink/35 focus:bg-mint/10"
            />
            <button
              type="button"
              disabled={saving}
              onClick={useMyLocation}
              className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-sky/10 text-[12px] font-bold text-sky transition active:scale-[0.98] disabled:opacity-50"
            >
              <LocateFixed className="h-3.5 w-3.5" /> 使用我的当前位置
            </button>
            {searching && <p className="mt-2 text-center text-[11px] text-ink-soft">搜索中…</p>}
            {candidates.length > 0 && (
              <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto">
                {candidates.slice(0, 8).map((c, i) => (
                  <li key={`${c.name}-${i}`}>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void savePoint({ place_name: c.name, lat: c.lat, lng: c.lng })}
                      className="w-full rounded-xl bg-cream px-3 py-2 text-left transition active:scale-[0.98]"
                    >
                      <p className="truncate text-[12px] font-bold text-ink">{c.name}</p>
                      <p className="truncate text-[10px] text-ink-soft">{c.city} {c.address}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* 成员耗时列表 */}
      <div className="rounded-2xl bg-white p-3 shadow-sm shadow-ink/[0.04]">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[13px] font-bold text-ink">成员到集合点耗时</p>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="flex items-center gap-1 text-[11px] font-bold text-mint-deep disabled:opacity-50"
          >
            <RefreshCw className={cn('h-3 w-3', loading && 'animate-spin')} /> 刷新
          </button>
        </div>
        <ul className="space-y-2">
          {data.members.map((m) => (
            <li key={m.user_id ?? m.name} className="flex items-center gap-2">
              <UserAvatar url={m.avatar_url} name={m.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-bold text-ink">
                  {m.name}
                  {m.user_id === currentUserId && <span className="ml-1 text-[10px] font-semibold text-mint-deep">（我）</span>}
                </p>
                <p className="truncate text-[10px] text-ink-soft">{m.departure?.name ?? '未设置出发点'}</p>
              </div>
              {m.status === 'ok' && m.duration_min != null ? (
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold',
                    summary.max_min != null && m.duration_min === summary.max_min && summary.verdict === 'unfair'
                      ? 'bg-coral/10 text-coral'
                      : 'bg-mint/10 text-mint-deep',
                  )}
                >
                  约 {m.duration_min} 分钟
                </span>
              ) : m.status === 'unreachable' ? (
                <span className="shrink-0 text-[10px] text-ink-soft">无法计算</span>
              ) : (
                <span className="shrink-0 text-[10px] text-ink-soft">待设置</span>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-2.5 text-[10px] leading-relaxed text-ink-soft">
          耗时按高德公交/地铁路线估算（含步行接驳），短距离降级为步行。设置出发点后立即参与比较。
        </p>
      </div>
    </div>
  );
}

/* ============================== 容器 ============================== */

export function TripTools({ tripId, currentUserId, initialBudget, initialTab = 'bill' }: TripToolsProps) {
  const [tab, setTab] = useState<ToolTab>(initialTab);
  const [bill, setBill] = useState<TripBill | null>(null);

  const loadBill = useCallback(async () => {
    try {
      setBill(await fetchTripBill(tripId));
    } catch {
      // 静默：面板内展示空账单
    }
  }, [tripId]);

  useEffect(() => {
    if (tab === 'bill') void loadBill();
  }, [tab, loadBill]);

  const tabs: { key: ToolTab; label: string; icon: React.ReactNode }[] = [
    { key: 'bill', label: 'AA 账单', icon: <ReceiptText className="h-3.5 w-3.5" /> },
    { key: 'checklist', label: '物品清单', icon: <CheckSquare className="h-3.5 w-3.5" /> },
    { key: 'budget', label: '预算', icon: <Wallet className="h-3.5 w-3.5" /> },
    { key: 'fairness', label: '会合', icon: <MapPin className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex shrink-0 gap-1 rounded-full bg-ink/[0.05] p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            aria-pressed={tab === t.key}
            className={cn(
              'flex h-9 flex-1 items-center justify-center gap-1 rounded-full text-xs font-bold transition',
              tab === t.key ? 'bg-white text-mint-deep shadow-sm' : 'text-ink-soft',
            )}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {tab === 'bill' && <BillPanel tripId={tripId} currentUserId={currentUserId} bill={bill} onReload={loadBill} />}
        {tab === 'checklist' && <ChecklistPanel tripId={tripId} />}
        {tab === 'budget' && <BudgetPanel tripId={tripId} initialBudget={initialBudget} />}
        {tab === 'fairness' && <FairnessPanel tripId={tripId} currentUserId={currentUserId} />}
      </div>
    </div>
  );
}
