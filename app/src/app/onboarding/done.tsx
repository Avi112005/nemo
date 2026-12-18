import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react-native';
import { Nemo } from '@/components/nemo/Nemo';
import { Confetti } from '@/components/Confetti';
import { CoinJar } from '@/components/CoinJar';
import { Amount } from '@/components/Brand';
import { LinearGradient } from 'expo-linear-gradient';
import { Button, Est, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { invalidateMoney, type Snapshot } from '@/lib/queries';
import { money, setCurrency } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { getPermission, scheduleReminders, DEFAULT_PREFS } from '@/lib/notifications';
import { C, F, R, cat, shadow } from '@/theme';

const STEPS = ['Adding up your income', 'Mapping your monthly costs', 'Checking what’s left to save', 'Writing your first insights'];

export default function Reveal() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);

  const load = async () => {
    setError(null);
    setStep(0);
    const id = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length)), 600);
    try {
      const [s, me] = await Promise.all([api<Snapshot>('/snapshot'), api('/me')]);
      setCurrency(s.currency);
      setName(me.profile?.name ?? '');
      await new Promise((r) => setTimeout(r, 2600));
      clearInterval(id);
      setStep(STEPS.length);
      setSnap(s);
      haptic('success');
    } catch (e: any) {
      clearInterval(id);
      setError(e.message);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const finish = async () => {
    setFinishing(true);
    try {
      await api('/profile', { method: 'PATCH', body: { onboarding: { completed: true } } });
      // Ask for notifications at a moment where the value is obvious.
      const perm = await getPermission(true);
      if (perm === 'granted') await scheduleReminders(DEFAULT_PREFS, { name });
      await invalidateMoney(qc);
      router.replace('/(tabs)');
    } catch (e: any) {
      setError(e.message);
      setFinishing(false);
    }
  };

  const income = snap ? (snap.income.stated || snap.income.actual) : 0;
  const planned = snap ? (snap.plan.plannedTotal || snap.spent.actual) : 0;
  const commitments = snap ? snap.commitments.debtRepayment + snap.commitments.other : 0;
  const free = income - planned - commitments;
  const topPlanned = snap
    ? Object.entries(snap.plan.plannedExpenses)
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
    : [];

  if (!snap)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: C.paper }}>
        <Nemo size={170} mood={error ? 'concerned' : 'thinking'} />
        <Txt v="h2" center style={{ marginTop: 10 }}>
          {error ? 'Hmm, that didn’t work' : 'Building your money picture…'}
        </Txt>
        {error ? (
          <>
            <Txt v="body" center color={C.ink2} style={{ marginTop: 8 }}>
              {error}
            </Txt>
            <Button title="Try again" onPress={load} style={{ marginTop: 20, alignSelf: 'stretch' }} />
          </>
        ) : (
          <View style={{ marginTop: 24, gap: 12, alignSelf: 'stretch', paddingHorizontal: 20 }}>
            {STEPS.map((s, i) => (
              <Animated.View key={s} entering={FadeIn.delay(i * 120)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: i <= step ? 1 : 0.3 }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: i < step ? C.mintDeep : C.line, alignItems: 'center', justifyContent: 'center' }}>{i < step ? <Check size={13} color="#fff" strokeWidth={3} /> : null}</View>
                <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.ink }}>{s}</Text>
              </Animated.View>
            ))}
          </View>
        )}
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 24, paddingHorizontal: 22, paddingBottom: 130 }}>
        <View style={{ alignItems: 'center' }}>
          <Nemo size={160} mood="celebrate" />
        </View>
        <Animated.View entering={FadeInDown.delay(150)}>
          <Txt v="h1" center style={{ marginTop: 6 }}>
            {name ? `${name}, here’s your\nmoney picture` : 'Here’s your\nmoney picture'}
          </Txt>
        </Animated.View>

        <Animated.View entering={FadeInUp.delay(350).springify()} style={{ marginTop: 22, borderRadius: R.xl + 4, overflow: 'hidden', borderWidth: 1, borderColor: '#F3E6C8', ...shadow(2) }}>
          <LinearGradient colors={['#FFF3D1', '#FFF9EC', '#FFFFFF']} start={{ x: 0.9, y: 0 }} end={{ x: 0.1, y: 1 }} style={{ padding: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontFamily: F.displayItalic, fontSize: 15, color: C.ink2 }}>free each month</Text>
                  <Est />
                </View>
                <Amount value={free} size={40} color={free >= 0 ? C.ink : C.coral} style={{ marginTop: 2 }} />
                <Text style={{ fontFamily: F.body, fontSize: 13.5, lineHeight: 19, color: C.ink2, marginTop: 4 }}>{free >= 0 ? 'to save or spend after your costs' : 'more goes out than comes in — let’s fix that together'}</Text>
              </View>
              <CoinJar level={income ? Math.max(0, free) / income : 0} width={96} tone={free < 0 ? 'empty' : 'good'} label={income ? `${Math.round((Math.max(0, free) / income) * 100)}%` : undefined} />
            </View>
            <View style={{ height: 1, backgroundColor: C.line, marginVertical: 14 }} />
            <Line label="Income" value={money(income)} />
            <Line label="Planned spending" value={`−${money(planned)}`} />
            {commitments ? <Line label="Loans & commitments" value={`−${money(commitments)}`} /> : null}
            {snap.savings.current ? <Line label="Savings today" value={money(snap.savings.current)} /> : null}
          </LinearGradient>
        </Animated.View>

        {topPlanned.length ? (
          <Animated.View entering={FadeInUp.delay(550)} style={{ marginTop: 16 }}>
            <Txt v="label" style={{ marginBottom: 10 }}>
              Where most of it goes
            </Txt>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {topPlanned.map(([k, v]) => (
                <View key={k} style={{ flex: 1, backgroundColor: C.card, borderRadius: R.lg, padding: 12, borderWidth: 1, borderColor: C.lineSoft }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: cat(k).color }} />
                  <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 12.5, color: C.ink2, marginTop: 8 }}>
                    {cat(k).label}
                  </Text>
                  <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink, marginTop: 2 }}>{money(v)}</Text>
                </View>
              ))}
            </View>
          </Animated.View>
        ) : null}

        <Animated.View entering={FadeInUp.delay(750)} style={{ marginTop: 16, backgroundColor: C.mintWash, borderRadius: R.lg, padding: 16, flexDirection: 'row', gap: 12 }}>
          <Text style={{ fontSize: 20 }}>💬</Text>
          <Text style={{ flex: 1, fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.mintInk }}>
            {free > income * 0.2
              ? `Nice cushion! If you move ${money(Math.round((free * 0.6) / 100) * 100)} to savings on payday, you’d still have room to breathe.`
              : free > 0
                ? 'Things are tight but positive. I’ll help you find a few easy wins in your spending.'
                : 'Your costs are higher than your income right now. Let’s look at the biggest ones first — ask me anytime.'}
          </Text>
        </Animated.View>
        <Txt v="bodySm" center color={C.ink3} style={{ marginTop: 14 }}>
          Numbers marked “est.” come from your answers. They turn into real figures as you add transactions.
        </Txt>
      </ScrollView>
      <Confetti />
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 20, paddingBottom: insets.bottom + 14 }}>
        <Button title="Take me to my dashboard" onPress={finish} loading={finishing} />
      </View>
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 }}>
      <Text style={{ fontFamily: F.body, fontSize: 14, color: C.ink2 }}>{label}</Text>
      <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.ink, fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}
