import { useState } from 'react';
import { Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react-native';
import { Sheet, sheetClose } from './Sheet';
import { AmountInput } from './OnboardingKit';
import { Button, CatIcon, Field, PressScale, Txt, toast } from './ui';
import { api } from '@/lib/api';
import { invalidateMoney, type Snapshot, type Tx } from '@/lib/queries';
import { isoToday, shortDate } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { confirm } from '@/lib/confirm';
import { checkSpendingLimits } from '@/lib/alerts';
import { C, CAT, EXPENSE_CATS, F, INCOME_CATS, R } from '@/theme';

const shiftDay = (iso: string, d: number) => {
  const [y, m, dd] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, dd + d);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};

export function TxForm({ existing, presetType = 'expense', preset }: { existing?: Tx; presetType?: 'expense' | 'income'; preset?: { amount?: number; description?: string; category?: string } }) {
  const qc = useQueryClient();
  const [type, setType] = useState<'expense' | 'income'>(existing?.type ?? presetType);
  const [amount, setAmount] = useState<number | undefined>(existing?.amount ?? preset?.amount);
  const [category, setCategory] = useState<string | null>(existing?.category ?? (preset?.category && CAT[preset.category] ? preset.category : null));
  const [description, setDescription] = useState(existing?.description ?? preset?.description ?? '');
  const [date, setDate] = useState(existing?.date ?? isoToday());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cats = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
  const today = isoToday();

  const save = async () => {
    if (!amount) return setError('Enter an amount');
    if (!category) return setError('Pick a category');
    setSaving(true);
    setError(null);
    const before = qc.getQueryData<Snapshot>(['snapshot', 'default']);
    const body = { type, amount, category, description: description.trim() || CAT[category].label, date };
    try {
      if (existing) await api(`/transactions/${existing.id}`, { method: 'PATCH', body });
      else await api('/transactions', { body });
      haptic('success');
      await invalidateMoney(qc);
      toast({ title: existing ? 'Saved' : type === 'expense' ? 'Expense added' : 'Income added', body: existing ? undefined : 'Your dashboard is up to date.', tone: 'good' });
      if (type === 'expense') {
        const me: any = qc.getQueryData(['me']);
        void checkSpendingLimits(category, before, me?.profile?.notifications?.limits !== false);
      }
      sheetClose();
    } catch (e: any) {
      haptic('error');
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!existing) return;
    if (!(await confirm('Delete this transaction?', `${existing.description} will be removed from your records.`))) return;
    try {
      await api(`/transactions/${existing.id}`, { method: 'DELETE' });
      haptic('warning');
      await invalidateMoney(qc);
      toast({ title: 'Transaction deleted', tone: 'info' });
      sheetClose();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <Sheet
      title={existing ? 'Edit transaction' : type === 'expense' ? 'Add an expense' : 'Add income'}
      footer={
        <View style={{ gap: 8 }}>
          {error ? <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: '#B63A2E', textAlign: 'center' }}>{error}</Text> : null}
          <Button title={existing ? 'Save changes' : 'Save'} onPress={save} loading={saving} />
          {existing ? <Button title="Delete" variant="danger" small icon={<Trash2 size={16} color="#B63A2E" />} onPress={remove} /> : null}
        </View>
      }
    >
      <View style={{ flexDirection: 'row', backgroundColor: C.paper2, borderRadius: R.pill, padding: 4 }}>
        {(['expense', 'income'] as const).map((t) => (
          <PressScale
            key={t}
            hapticKind="select"
            onPress={() => {
              setType(t);
              setCategory(null);
            }}
            style={{ flex: 1, height: 40, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: type === t ? C.card : 'transparent' }}
          >
            <Text style={{ fontFamily: F.bold, fontSize: 14, color: type === t ? C.ink : C.ink2 }}>{t === 'expense' ? 'Money out' : 'Money in'}</Text>
          </PressScale>
        ))}
      </View>

      <View style={{ paddingVertical: 18, alignItems: 'center' }}>
        <AmountInput value={amount} onChange={(v) => { setAmount(v); setError(null); }} autoFocus={!existing} style={{ maxWidth: 300 }} accessibilityLabel="Amount" />
      </View>

      <Txt v="label" style={{ marginBottom: 10 }}>
        Category
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
        {cats.map((k, i) => {
          const sel = category === k;
          return (
            <PressScale
              key={k}
              hapticKind="select"
              onPress={() => { setCategory(k); setError(null); }}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
              accessibilityLabel={CAT[k].label}
              style={{ width: '23.5%', marginRight: i % 4 === 3 ? 0 : '2%', alignItems: 'center', gap: 6, paddingVertical: 10, borderRadius: R.md, backgroundColor: sel ? CAT[k].tint : C.card, borderWidth: 1.5, borderColor: sel ? CAT[k].color : C.lineSoft }}
            >
              <CatIcon category={k} size={34} />
              <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 11, color: C.ink, paddingHorizontal: 4 }}>
                {CAT[k].label.split(' ')[0].replace(',', '')}
              </Text>
            </PressScale>
          );
        })}
      </View>

      <Field label="Description" placeholder={category ? `e.g. ${EXAMPLES[category] ?? CAT[category].label}` : 'What was it?'} value={description} onChangeText={setDescription} containerStyle={{ marginTop: 18 }} maxLength={120} />

      <Txt v="label" style={{ marginTop: 18, marginBottom: 10 }}>
        Date
      </Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {[today, shiftDay(today, -1)].map((d, i) => (
          <PressScale key={d} hapticKind="select" onPress={() => setDate(d)} style={{ paddingHorizontal: 14, height: 40, borderRadius: R.pill, justifyContent: 'center', backgroundColor: date === d ? C.ink : C.card, borderWidth: 1.5, borderColor: date === d ? C.ink : C.line }}>
            <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: date === d ? '#fff' : C.ink }}>{i === 0 ? 'Today' : 'Yesterday'}</Text>
          </PressScale>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 'auto', backgroundColor: C.card, borderRadius: R.pill, borderWidth: 1.5, borderColor: date !== today && date !== shiftDay(today, -1) ? C.ink : C.line }}>
          <PressScale onPress={() => setDate(shiftDay(date, -1))} accessibilityLabel="Previous day" style={{ width: 36, height: 38, alignItems: 'center', justifyContent: 'center' }}>
            <ChevronLeft size={16} color={C.ink} />
          </PressScale>
          <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.ink, minWidth: 52, textAlign: 'center' }}>{shortDate(date)}</Text>
          <PressScale onPress={() => date < today && setDate(shiftDay(date, 1))} accessibilityLabel="Next day" style={{ width: 36, height: 38, alignItems: 'center', justifyContent: 'center', opacity: date < today ? 1 : 0.3 }}>
            <ChevronRight size={16} color={C.ink} />
          </PressScale>
        </View>
      </View>
    </Sheet>
  );
}

const EXAMPLES: Record<string, string> = {
  housing: 'December rent',
  groceries: 'BigBasket order',
  dining: 'Dinner with friends',
  transport: 'Uber to office',
  bills: 'Electricity bill',
  shopping: 'New shoes',
  entertainment: 'Movie tickets',
  subscriptions: 'Netflix',
  health: 'Pharmacy',
  education: 'Online course',
  debt: 'Loan EMI',
  salary: 'December salary',
  freelance: 'Client invoice',
};
