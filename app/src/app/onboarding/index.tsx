import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Check, ChevronRight, FileText, Keyboard, LogOut, Mic } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { Nemo } from '@/components/nemo/Nemo';
import { CoinJar } from '@/components/CoinJar';
import { Button, PressScale, Skeleton, Txt } from '@/components/ui';
import { api, useAuth } from '@/lib/api';
import { useMe, useStatements } from '@/lib/queries';
import { SECTIONS, useOnboarding } from '@/lib/onboarding';
import { setCurrency } from '@/lib/format';
import { C, F, R, shadow } from '@/theme';

/**
 * Onboarding home. Always shows where you are, lets you jump back into any
 * section, pick voice or typing, and add a bank statement at any point.
 */
export default function OnboardingHub() {
  const insets = useSafeAreaInsets();
  const me = useMe();
  const incomes = useQuery({ queryKey: ['incomes'], queryFn: () => api<any[]>('/incomes') });
  const statements = useStatements();
  const { loaded, dirty, hydrateFrom } = useOnboarding();
  const [mode, setMode] = useState<'manual' | 'voice'>('manual');
  const signOut = useAuth((s) => s.signOut);

  useEffect(() => {
    if (!me.data || !incomes.data) return;
    // Money can also change in the Money tab or a statement import, so follow the server unless there are unsaved answers.
    if (!loaded || !dirty) hydrateFrom(me.data.profile, incomes.data);
    if (!loaded) {
      setCurrency(me.data.profile.currency);
      if (me.data.profile.onboarding?.mode) setMode(me.data.profile.onboarding.mode);
    }
  }, [me.data, incomes.data, loaded, dirty, hydrateFrom]);

  const status = me.data?.profile.onboarding?.sections ?? {};
  const imported = (statements.data ?? []).some((s) => s.status === 'imported');
  const doneCount = SECTIONS.filter((s) => status[s.key] === 'done' || status[s.key] === 'skipped').length;
  const next = SECTIONS.find((s) => status[s.key] !== 'done' && status[s.key] !== 'skipped');
  const requiredDone = SECTIONS.filter((s) => s.required).every((s) => status[s.key] === 'done');
  const name = me.data?.profile.name ?? me.data?.user.name ?? '';
  const started = doneCount > 0 || imported;

  const nemoLine = useMemo(() => {
    if (!started) return `Hi ${name || 'there'}! I’ll ask a few quick questions so I can actually be useful. Talk or type — whatever’s easier.`;
    if (next) return `Nice, ${doneCount} of ${SECTIONS.length} done. Next up: ${next.title.toLowerCase()}.`;
    return 'That’s everything I need. Ready to see your money picture?';
  }, [started, name, next, doneCount]);

  const choose = (m: 'manual' | 'voice') => {
    setMode(m);
    void api('/profile', { method: 'PATCH', body: { onboarding: { mode: m } } });
  };
  const open = (key: string) => router.push(mode === 'voice' ? `/onboarding/voice?section=${key}` : `/onboarding/${key}`);

  if (me.isLoading || !loaded)
    return (
      <View style={{ flex: 1, padding: 24, paddingTop: insets.top + 40, gap: 16 }}>
        <Skeleton h={120} r={24} />
        <Skeleton h={64} r={20} />
        <Skeleton h={64} r={20} />
        <Skeleton h={64} r={20} />
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 140 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <CoinJar level={doneCount / SECTIONS.length} width={38} tone="mint" />
            <View>
              <Text style={{ fontFamily: F.display, fontSize: 17, color: C.ink }}>Your money picture</Text>
              <Text style={{ fontFamily: F.semi, fontSize: 12, color: C.mintInk }}>{doneCount} of {SECTIONS.length} filled in</Text>
            </View>
          </View>
          <PressScale onPress={signOut} accessibilityLabel="Log out" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 6 }}>
            <LogOut size={15} color={C.ink3} />
            <Text style={{ fontFamily: F.semi, fontSize: 12.5, color: C.ink3 }}>Log out</Text>
          </PressScale>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
          <Nemo size={110} mood={!started ? 'wave' : next ? 'happy' : 'excited'} />
          <View style={{ flex: 1, backgroundColor: C.card, borderRadius: 22, borderTopLeftRadius: 6, padding: 14, ...shadow(1) }}>
            <Text style={{ fontFamily: F.body, fontSize: 14.5, lineHeight: 21, color: C.ink }}>{nemoLine}</Text>
          </View>
        </View>

        {/* Mode */}
        <Txt v="label" style={{ marginTop: 22, marginBottom: 10 }}>
          How do you want to answer?
        </Txt>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <ModeCard active={mode === 'voice'} onPress={() => choose('voice')} icon={<Mic size={20} color={mode === 'voice' ? '#fff' : C.ink} />} title="Talk to Nemo" sub="Just say it, I’ll fill it in" />
          <ModeCard active={mode === 'manual'} onPress={() => choose('manual')} icon={<Keyboard size={20} color={mode === 'manual' ? '#fff' : C.ink} />} title="Type it in" sub="Quick taps, one at a time" />
        </View>

        {/* Statement shortcut */}
        <Animated.View entering={FadeInDown.delay(100)}>
          <PressScale onPress={() => router.push('/onboarding/statement')} style={{ marginTop: 14, borderRadius: R.xl, backgroundColor: C.night, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14, overflow: 'hidden' }}>
            <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: 'rgba(79,216,196,0.18)', alignItems: 'center', justifyContent: 'center' }}>
              {imported ? <Check size={22} color={C.mint} /> : <FileText size={22} color={C.mint} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 15.5, color: '#fff' }}>{imported ? 'Statement imported' : 'Have a bank statement?'}</Text>
              <Text style={{ fontFamily: F.body, fontSize: 13, color: 'rgba(255,255,255,0.68)', marginTop: 3, lineHeight: 18 }}>
                {imported ? 'Your real transactions are in. Add another anytime.' : 'Upload a PDF and I’ll pull out every transaction for you. Optional.'}
              </Text>
            </View>
            <ChevronRight size={20} color="rgba(255,255,255,0.6)" />
          </PressScale>
        </Animated.View>

        {/* Sections */}
        <Txt v="label" style={{ marginTop: 24, marginBottom: 10 }}>
          The essentials
        </Txt>
        <View style={{ gap: 10 }}>
          {SECTIONS.map((s, i) => {
            const st = status[s.key];
            const done = st === 'done';
            const isNext = next?.key === s.key;
            return (
              <Animated.View key={s.key} entering={FadeInDown.delay(140 + i * 50)}>
                <PressScale
                  onPress={() => open(s.key)}
                  accessibilityLabel={`${s.title}, ${done ? 'done' : st === 'partial' ? 'in progress' : st === 'skipped' ? 'skipped' : 'not started'}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.card, borderRadius: R.lg, padding: 14, borderWidth: 1.5, borderColor: isNext ? C.ink : C.lineSoft }}
                >
                  <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: done ? C.mintTint : C.paper2, alignItems: 'center', justifyContent: 'center' }}>
                    {done ? <Check size={20} color={C.mintDeep} strokeWidth={3} /> : <Text style={{ fontSize: 20 }}>{s.emoji}</Text>}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 15.5, color: C.ink }}>
                      {s.title}
                      {s.required ? '' : <Text style={{ fontFamily: F.body, color: C.ink3, fontSize: 13 }}>  · optional</Text>}
                    </Text>
                    <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2, marginTop: 2 }}>
                      {done ? 'Done — tap to edit' : st === 'partial' ? 'Started — pick up where you left off' : st === 'skipped' ? 'Skipped — add it anytime' : s.blurb}
                    </Text>
                  </View>
                  <ChevronRight size={18} color={C.ink3} />
                </PressScale>
              </Animated.View>
            );
          })}
        </View>
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingBottom: insets.bottom + 16, paddingTop: 12, backgroundColor: 'rgba(251,246,238,0.96)' }}>
        {me.data?.profile.onboarding?.completed ? (
          <Button title="Back to my dashboard" onPress={() => router.replace('/(tabs)')} />
        ) : next && !(requiredDone && !next.required && doneCount >= 3) ? (
          <Button title={started ? `Continue · ${next.title}` : `Start with ${mode === 'voice' ? 'voice' : 'a few taps'}`} onPress={() => open(next.key)} />
        ) : (
          <Button title="Build my dashboard" variant="mint" onPress={() => router.push('/onboarding/done')} />
        )}
        {requiredDone && next && !me.data?.profile.onboarding?.completed ? (
          <Button title="That’s enough for now — show my dashboard" variant="ghost" small onPress={() => router.push('/onboarding/done')} style={{ marginTop: 6 }} />
        ) : null}
      </View>
    </View>
  );
}

function ModeCard({ active, onPress, icon, title, sub }: { active: boolean; onPress: () => void; icon: React.ReactNode; title: string; sub: string }) {
  return (
    <PressScale
      onPress={onPress}
      hapticKind="select"
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      style={{ flex: 1, borderRadius: R.lg, padding: 14, gap: 10, backgroundColor: active ? C.ink : C.card, borderWidth: 1.5, borderColor: active ? C.ink : C.line }}
    >
      {icon}
      <View>
        <Text style={{ fontFamily: F.bold, fontSize: 15, color: active ? '#fff' : C.ink }}>{title}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 12.5, color: active ? 'rgba(255,255,255,0.7)' : C.ink2, marginTop: 2 }}>{sub}</Text>
      </View>
    </PressScale>
  );
}
