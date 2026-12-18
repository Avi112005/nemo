import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react-native';
import { Sheet, sheetClose } from '@/components/Sheet';
import { AmountInput, ChipRow } from '@/components/OnboardingKit';
import { Button, Field, PressScale, Txt, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { invalidateMoney, useIncomes } from '@/lib/queries';
import { confirm } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { money } from '@/lib/format';
import { toMonthly } from '@/lib/onboarding';
import { C, F, R } from '@/theme';

const SOURCES = [
  { key: 'salary', label: 'Salary' },
  { key: 'freelance', label: 'Freelance' },
  { key: 'business', label: 'Business' },
  { key: 'investment', label: 'Investments' },
  { key: 'gift', label: 'Gift' },
  { key: 'other_income', label: 'Other' },
];
const FREQ = [
  { key: 'monthly', label: 'Monthly' },
  { key: 'biweekly', label: 'Every 2 weeks' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'annually', label: 'Yearly' },
  { key: 'irregular', label: 'Irregular' },
];

/** Add (id = "new") or edit an income stream. */
export default function IncomeSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const incomes = useIncomes();
  const existing = id !== 'new' ? incomes.data?.find((i) => i.id === id) : undefined;
  const [label, setLabel] = useState('');
  const [source, setSource] = useState('salary');
  const [amount, setAmount] = useState<number | undefined>();
  const [frequency, setFrequency] = useState('monthly');
  const [primary, setPrimary] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (existing) {
      setLabel(existing.label);
      setSource(existing.source);
      setAmount(existing.amount);
      setFrequency(existing.frequency);
      setPrimary(existing.is_primary);
    } else if (incomes.data && !incomes.data.length) setPrimary(true);
  }, [existing, incomes.data]);

  const save = async () => {
    if (!amount) return setError('Enter an amount');
    setSaving(true);
    const body = { label: label.trim() || SOURCES.find((s) => s.key === source)!.label, source, amount, frequency, is_primary: primary };
    try {
      if (existing) await api(`/incomes/${existing.id}`, { method: 'PATCH', body });
      else await api('/incomes', { body });
      haptic('success');
      await invalidateMoney(qc);
      toast({ title: existing ? 'Income updated' : 'Income added', body: 'Nemo’s numbers now include this.', tone: 'good' });
      sheetClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!existing || !(await confirm('Remove this income?', `${existing.label} will no longer count towards your monthly income.`, 'Remove'))) return;
    await api(`/incomes/${existing.id}`, { method: 'DELETE' });
    haptic('warning');
    await invalidateMoney(qc);
    sheetClose();
  };

  return (
    <Sheet
      title={existing ? 'Edit income' : 'Add income'}
      subtitle="Regular money coming in — salary, freelance, rent you receive…"
      footer={
        <View style={{ gap: 8 }}>
          {error ? <Text style={{ fontFamily: F.semi, color: '#B63A2E', textAlign: 'center' }}>{error}</Text> : null}
          <Button title="Save" onPress={save} loading={saving} />
          {existing ? <Button title="Remove income" variant="danger" small icon={<Trash2 size={16} color="#B63A2E" />} onPress={remove} /> : null}
        </View>
      }
    >
      <View style={{ backgroundColor: C.card, borderRadius: R.xl, padding: 18, borderWidth: 1.5, borderColor: C.line }}>
        <AmountInput value={amount} onChange={(v) => { setAmount(v); setError(null); }} autoFocus={!existing} />
      </View>
      {amount && frequency !== 'monthly' && frequency !== 'irregular' ? (
        <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.mintInk, marginTop: 8 }}>≈ {money(toMonthly(amount, frequency))} a month</Text>
      ) : null}
      <Txt v="label" style={{ marginTop: 18, marginBottom: 10 }}>
        How often
      </Txt>
      <ChipRow options={FREQ} value={frequency} onChange={setFrequency} />
      <Txt v="label" style={{ marginTop: 18, marginBottom: 10 }}>
        Source
      </Txt>
      <ChipRow options={SOURCES} value={source} onChange={setSource} />
      <Field label="Name" placeholder="e.g. Acme Technologies" value={label} onChangeText={setLabel} containerStyle={{ marginTop: 18 }} maxLength={60} />
      <PressScale hapticKind="select" onPress={() => setPrimary((p) => !p)} style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: R.lg, backgroundColor: C.card, borderWidth: 1.5, borderColor: primary ? C.mintDeep : C.line }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.ink }}>Main income</Text>
          <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.ink2, marginTop: 2 }}>Your primary paycheck</Text>
        </View>
        <View style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: primary ? C.mintDeep : C.line, padding: 3, alignItems: primary ? 'flex-end' : 'flex-start' }}>
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }} />
        </View>
      </PressScale>
    </Sheet>
  );
}
