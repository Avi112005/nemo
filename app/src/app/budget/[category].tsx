import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react-native';
import { Sheet, sheetClose } from '@/components/Sheet';
import { AmountInput } from '@/components/OnboardingKit';
import { Button, CatIcon, PressScale, Txt, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { invalidateMoney, useBudgets, useSnapshot, type Tx } from '@/lib/queries';
import { haptic } from '@/lib/haptics';
import { money } from '@/lib/format';
import { C, F, R, cat } from '@/theme';

/** Set a category budget, or the overall monthly budget (category = "total"). */
export default function BudgetSheet() {
  const { category } = useLocalSearchParams<{ category: string }>();
  const isTotal = category === 'total';
  const qc = useQueryClient();
  const snap = useSnapshot();
  const budgets = useBudgets();
  const history = useQuery({ queryKey: ['tx', { category, type: 'expense' }], queryFn: () => api<Tx[]>(`/transactions?type=expense${isTotal ? '' : `&category=${category}`}&limit=500`) });
  const current = isTotal ? (snap.data?.budget.source === 'custom' ? snap.data.budget.total : null) : (budgets.data?.find((b) => b.category === category)?.monthly_limit ?? null);
  const [amount, setAmount] = useState<number | undefined>();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (current != null && amount === undefined) setAmount(current);
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  // Typical monthly spend over the last few complete months: a sensible anchor.
  const avg = useMemo(() => {
    const txs = history.data ?? [];
    const cur = snap.data?.month;
    const by = new Map<string, number>();
    for (const t of txs) {
      const m = t.date.slice(0, 7);
      if (m === cur) continue;
      by.set(m, (by.get(m) ?? 0) + t.amount);
    }
    const vals = [...by.values()].slice(0, 3);
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length / 100) * 100 : null;
  }, [history.data, snap.data?.month]);
  const spentNow = isTotal ? snap.data?.spent.actual : snap.data?.spent.byCategory.find((r) => r.category === category)?.actual;
  const plan = isTotal ? snap.data?.plan.plannedTotal : snap.data?.plan.plannedExpenses?.[category];

  const save = async () => {
    if (!amount) return;
    setSaving(true);
    try {
      if (isTotal) await api('/profile', { method: 'PATCH', body: { monthlyBudget: amount } });
      else await api('/budgets', { method: 'PUT', body: { category, monthly_limit: amount } });
      haptic('success');
      await invalidateMoney(qc);
      toast({ title: 'Budget saved', body: `${isTotal ? 'Monthly budget' : cat(category).label}: ${money(amount)}`, tone: 'good' });
      sheetClose();
    } catch (e: any) {
      toast({ title: 'Couldn’t save', body: e.message, tone: 'warn' });
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (isTotal) await api('/profile', { method: 'PATCH', body: { monthlyBudget: null } });
    else await api(`/budgets/${category}`, { method: 'DELETE' });
    haptic('warning');
    await invalidateMoney(qc);
    sheetClose();
  };

  const suggestions = [avg && { l: 'Your average', v: avg }, avg && { l: 'Trim 10%', v: Math.round((avg * 0.9) / 100) * 100 }, plan && { l: 'Your plan', v: plan }].filter(Boolean) as { l: string; v: number }[];

  return (
    <Sheet
      title={isTotal ? 'Monthly budget' : `${cat(category).label} budget`}
      subtitle={isTotal ? 'The most you want to spend in a month, across everything.' : 'Nemo will warn you at 80% and when you go over.'}
      footer={
        <View style={{ gap: 8 }}>
          <Button title="Save budget" onPress={save} loading={saving} disabled={!amount} />
          {current != null ? <Button title="Remove budget" variant="danger" small icon={<Trash2 size={16} color="#B63A2E" />} onPress={remove} /> : null}
        </View>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        {!isTotal ? <CatIcon category={category} size={44} /> : null}
        <Text style={{ flex: 1, fontFamily: F.body, fontSize: 14, color: C.ink2 }}>
          {spentNow != null ? `Spent so far this month: ` : ''}
          {spentNow != null ? <Text style={{ fontFamily: F.bold, color: C.ink }}>{money(spentNow)}</Text> : null}
        </Text>
      </View>
      <View style={{ backgroundColor: C.card, borderRadius: R.xl, padding: 18, borderWidth: 1.5, borderColor: C.line }}>
        <AmountInput value={amount} onChange={setAmount} autoFocus={current == null} />
      </View>
      {suggestions.length ? (
        <>
          <Txt v="label" style={{ marginTop: 16, marginBottom: 10 }}>
            Quick picks
          </Txt>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {suggestions.map((s) => (
              <PressScale key={s.l} hapticKind="select" onPress={() => setAmount(s.v)} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: R.md, backgroundColor: amount === s.v ? C.mintTint : C.card, borderWidth: 1.5, borderColor: amount === s.v ? C.mintDeep : C.line }}>
                <Text style={{ fontFamily: F.semi, fontSize: 12, color: C.ink2 }}>{s.l}</Text>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>{money(s.v)}</Text>
              </PressScale>
            ))}
          </View>
        </>
      ) : null}
    </Sheet>
  );
}
