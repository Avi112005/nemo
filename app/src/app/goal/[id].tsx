import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Minus, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { Sheet, sheetClose } from '@/components/Sheet';
import { AmountInput } from '@/components/OnboardingKit';
import { CoinJar } from '@/components/CoinJar';
import { Confetti } from '@/components/Confetti';
import { Nemo } from '@/components/nemo/Nemo';
import { Button, Field, PressScale, Txt, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { invalidateMoney, useGoals, type Goal } from '@/lib/queries';
import { confirm } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { money } from '@/lib/format';
import { C, F, R } from '@/theme';

const EMOJI = ['🛟', '🏖️', '💻', '🏡', '🚗', '✈️', '💍', '🎓', '📱', '🎁', '🐶', '🎯'];

export default function GoalSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goals = useGoals();
  const goal = id !== 'new' ? goals.data?.find((g) => g.id === id) : undefined;
  if (id !== 'new' && !goal) return <Sheet title="Goal">{goals.isLoading ? null : <Txt v="body">This goal no longer exists.</Txt>}</Sheet>;
  return goal ? <GoalDetail goal={goal} /> : <GoalForm />;
}

function GoalForm({ goal, onDone }: { goal?: Goal; onDone?: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(goal?.name ?? '');
  const [emoji, setEmoji] = useState(goal?.emoji ?? '🎯');
  const [target, setTarget] = useState<number | undefined>(goal?.target);
  const [saved, setSaved] = useState<number | undefined>(goal?.saved);
  const [monthly, setMonthly] = useState<number | undefined>(goal?.monthly_contribution ?? undefined);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const months = target && monthly ? Math.ceil(Math.max(0, target - (saved ?? 0)) / monthly) : null;

  const save = async () => {
    if (!name.trim()) return setErr('Give your goal a name');
    if (!target) return setErr('How much do you need?');
    setSaving(true);
    try {
      const body = { name: name.trim(), emoji, target, saved: saved ?? 0, monthly_contribution: monthly ?? null };
      if (goal) await api(`/goals/${goal.id}`, { method: 'PATCH', body });
      else await api('/goals', { body });
      haptic('success');
      await invalidateMoney(qc);
      toast({ title: goal ? 'Goal updated' : 'Goal created 🎯', body: goal ? undefined : 'Nemo will check in on it weekly.', tone: 'good' });
      if (onDone) onDone();
      else sheetClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      title={goal ? 'Edit goal' : 'New savings goal'}
      footer={
        <View style={{ gap: 8 }}>
          {err ? <Text style={{ fontFamily: F.semi, color: '#B63A2E', textAlign: 'center' }}>{err}</Text> : null}
          <Button title={goal ? 'Save changes' : 'Create goal'} onPress={save} loading={saving} />
        </View>
      }
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {EMOJI.map((e) => (
          <PressScale key={e} hapticKind="select" onPress={() => setEmoji(e)} style={{ width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: emoji === e ? C.mintTint : C.card, borderWidth: 1.5, borderColor: emoji === e ? C.mintDeep : C.line }}>
            <Text style={{ fontSize: 22 }}>{e}</Text>
          </PressScale>
        ))}
      </View>
      <Field label="Goal" placeholder="e.g. Emergency fund" value={name} onChangeText={(t) => { setName(t); setErr(null); }} containerStyle={{ marginTop: 16 }} maxLength={60} />
      <Row label="Target amount">
        <AmountInput size="md" value={target} onChange={(v) => { setTarget(v); setErr(null); }} />
      </Row>
      <Row label="Already saved">
        <AmountInput size="md" value={saved} onChange={setSaved} />
      </Row>
      <Row label="I can put aside each month (optional)">
        <AmountInput size="md" value={monthly} onChange={setMonthly} />
      </Row>
      {months != null ? (
        <Animated.View entering={FadeIn} style={{ marginTop: 12, backgroundColor: C.mintWash, borderRadius: R.md, padding: 12 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.mintInk }}>{months === 0 ? 'You’re already there! 🎉' : `At this pace you’ll get there in about ${months} month${months > 1 ? 's' : ''}.`}</Text>
        </Animated.View>
      ) : null}
    </Sheet>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 14, backgroundColor: C.card, borderRadius: R.lg, padding: 14, borderWidth: 1.5, borderColor: C.line, gap: 6 }}>
      <Txt v="label">{label}</Txt>
      {children}
    </View>
  );
}

function GoalDetail({ goal }: { goal: Goal }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [custom, setCustom] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const p = goal.target ? goal.saved / goal.target : 0;
  const left = Math.max(0, goal.target - goal.saved);
  useEffect(() => {
    if (celebrate) {
      const t = setTimeout(() => setCelebrate(false), 4200);
      return () => clearTimeout(t);
    }
  }, [celebrate]);

  if (editing) return <GoalForm goal={goal} onDone={() => setEditing(false)} />;

  const add = async (amt: number) => {
    if (!amt) return;
    setBusy(true);
    try {
      const r = await api<Goal & { justCompleted: boolean }>(`/goals/${goal.id}`, { method: 'PATCH', body: { add: amt } });
      await invalidateMoney(qc);
      setCustom(undefined);
      if (r.justCompleted) {
        haptic('success');
        setCelebrate(true);
      } else {
        haptic(amt > 0 ? 'success' : 'light');
        toast({ title: amt > 0 ? `${money(amt)} added to ${goal.name}` : `${money(-amt)} taken out`, body: amt > 0 && r.target ? `${Math.round((r.saved / r.target) * 100)}% of the way there.` : undefined, tone: 'good' });
      }
    } catch (e: any) {
      toast({ title: 'Couldn’t update goal', body: e.message, tone: 'warn' });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await confirm('Delete this goal?', `${goal.name} and its progress will be removed.`))) return;
    await api(`/goals/${goal.id}`, { method: 'DELETE' });
    haptic('warning');
    await invalidateMoney(qc);
    sheetClose();
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <Sheet
        footer={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Edit" variant="secondary" small icon={<Pencil size={15} color={C.ink} />} onPress={() => setEditing(true)} style={{ flex: 1 }} />
            <Button title="Delete" variant="danger" small icon={<Trash2 size={15} color="#B63A2E" />} onPress={remove} style={{ flex: 1 }} />
          </View>
        }
      >
        <View style={{ alignItems: 'center', paddingTop: 4 }}>
          {celebrate || goal.completed_at ? (
            <Animated.View entering={ZoomIn.springify()}>
              <Nemo size={130} mood="celebrate" />
            </Animated.View>
          ) : (
            <CoinJar level={p} width={118} tone="mint" label={goal.emoji} />
          )}
          <Txt v="h2" center style={{ marginTop: 12 }}>
            {celebrate ? 'You did it! 🎉' : goal.name}
          </Txt>
          <Text style={{ fontFamily: F.display, fontSize: 30, color: C.ink, marginTop: 6, fontVariant: ['tabular-nums'] }}>
            {money(goal.saved)} <Text style={{ fontFamily: F.body, fontSize: 16, color: C.ink2 }}>of {money(goal.target)}</Text>
          </Text>
          <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: goal.completed_at ? '#8A6410' : C.mintInk, marginTop: 6 }}>
            {goal.completed_at ? `${goal.name} is fully funded. Proud of you!` : `${Math.round(p * 100)}% there · ${money(left)} to go${goal.monthly_contribution ? ` · ~${months(left / goal.monthly_contribution)} at ${money(goal.monthly_contribution)}/mo` : ''}`}
          </Text>
        </View>

        <Txt v="label" style={{ marginTop: 22, marginBottom: 10 }}>
          Add to this goal
        </Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[500, 1000, 5000].map((a) => (
            <PressScale key={a} disabled={busy} onPress={() => add(a)} style={{ flex: 1, height: 48, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', backgroundColor: C.mintTint }}>
              <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.mintInk }}>+{money(a)}</Text>
            </PressScale>
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
          <View style={{ flex: 1, backgroundColor: C.card, borderRadius: R.md, paddingHorizontal: 14, height: 52, justifyContent: 'center', borderWidth: 1.5, borderColor: C.line }}>
            <AmountInput size="sm" value={custom} onChange={setCustom} placeholder="Other amount" />
          </View>
          <PressScale disabled={!custom || busy} onPress={() => custom && add(-Math.min(custom, goal.saved))} accessibilityLabel="Withdraw" style={{ width: 52, height: 52, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card, borderWidth: 1.5, borderColor: C.line, opacity: custom ? 1 : 0.4 }}>
            <Minus size={20} color={C.ink} />
          </PressScale>
          <PressScale disabled={!custom || busy} onPress={() => custom && add(custom)} accessibilityLabel="Add" style={{ width: 52, height: 52, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', backgroundColor: C.ink, opacity: custom ? 1 : 0.4 }}>
            <Plus size={20} color="#fff" />
          </PressScale>
        </View>
      </Sheet>
      {celebrate ? <Confetti /> : null}
    </View>
  );
}

const months = (n: number) => {
  const m = Math.max(1, Math.ceil(n));
  return `${m} month${m === 1 ? '' : 's'}`;
};
