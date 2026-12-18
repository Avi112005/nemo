import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { CoinJar } from '@/components/CoinJar';
import { Amount } from '@/components/Brand';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Plus, Sparkles, X } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Button, CatIcon, Field, IconButton, PressScale, Txt, toast } from '@/components/ui';
import { AmountInput, ChipRow, Choice, Hint, NemoSays, Question, SectionProgress } from '@/components/OnboardingKit';
import { AGE_RANGES, CHALLENGES, EMPLOYMENT, EXPENSE_FIELDS, FREQUENCIES, GOALS, INCOME_SOURCES, SECTIONS, monthlyIncome, saveSection, useEnsureDraft, useOnboarding, type Draft, type SectionKey } from '@/lib/onboarding';
import { CURRENCIES, money, setCurrency } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { C, F, R, cat } from '@/theme';
import type { NemoMood } from '@/components/nemo/Nemo';

type Step = { id: string; nemo: string; mood?: NemoMood; title: string; sub?: string; optional?: boolean; skipLabel?: string; valid?: (d: Draft) => boolean; render: () => ReactNode; when?: (d: Draft) => boolean };

export default function SectionFlow() {
  const { section } = useLocalSearchParams<{ section: SectionKey }>();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { draft: d, set } = useOnboarding();
  const ready = useEnsureDraft();
  const [i, setI] = useState(0);
  const [saving, setSaving] = useState(false);
  const sIndex = SECTIONS.findIndex((s) => s.key === section);
  const meta = SECTIONS[sIndex];

  const steps = useMemo(() => buildSteps(section, d, set).filter((s) => !s.when || s.when(d)), [section, d, set]);
  const step = steps[Math.min(i, steps.length - 1)];

  useEffect(() => {
    if (section === 'personal') setCurrency(d.currency);
  }, [section, d.currency]);

  if (!meta || !step || !ready) return null;

  const finish = async (status: 'done' | 'skipped' = 'done') => {
    setSaving(true);
    try {
      await saveSection(section, d, status);
      const fresh = await api('/me');
      qc.setQueryData(['me'], fresh);
      haptic('success');
      const me: any = fresh;
      const statuses = { ...(me?.profile?.onboarding?.sections ?? {}), [section]: status };
      const nextSec = SECTIONS.find((s) => statuses[s.key] !== 'done' && statuses[s.key] !== 'skipped');
      if (me?.profile?.onboarding?.completed) router.replace('/onboarding');
      else if (nextSec) router.replace(`/onboarding/${nextSec.key}`);
      else router.replace('/onboarding/done');
    } catch (e: any) {
      haptic('error');
      toast({ title: 'Couldn’t save that', body: e.message, tone: 'warn' });
    } finally {
      setSaving(false);
    }
  };

  const goNext = () => {
    if (i >= steps.length - 1) return finish('done');
    haptic('light');
    setI(i + 1);
  };
  const goBack = () => {
    if (i === 0) {
      // Leaving mid-section keeps answers and marks it as in progress.
      void saveSection(section, d, 'partial').catch(() => {});
      return router.canGoBack() ? router.back() : router.replace('/onboarding');
    }
    setI(i - 1);
  };
  const canGo = step.valid ? step.valid(d) : true;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.paper }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <IconButton label="Back" onPress={goBack}>
          <ArrowLeft size={20} color={C.ink} />
        </IconButton>
        <SectionProgress total={SECTIONS.length} current={sIndex} fraction={(i + 1) / (steps.length + 1)} />
        <Pressable
          hitSlop={10}
          onPress={() => {
            void saveSection(section, d, 'partial').catch(() => {});
            router.replace('/onboarding');
          }}
          accessibilityRole="button"
        >
          <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.ink2 }}>Save & exit</Text>
        </Pressable>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 18, paddingBottom: 40 }}>
        <Txt v="eyebrow" color={C.mintDeep}>
          {meta.emoji} {meta.title} · {i + 1} of {steps.length}
        </Txt>
        <Animated.View key={step.id} entering={FadeInRight.duration(320)} exiting={FadeOutLeft.duration(160)}>
          <View style={{ marginTop: 14 }}>
            <NemoSays text={step.nemo} mood={step.mood} />
          </View>
          <Question title={step.title} sub={step.sub} />
          {step.render()}
        </Animated.View>
      </ScrollView>

      <View style={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 14, paddingTop: 8, gap: 4 }}>
        <Button title={i >= steps.length - 1 ? (sIndex === SECTIONS.length - 1 ? 'Finish' : 'Save & continue') : 'Continue'} onPress={goNext} disabled={!canGo} loading={saving} />
        {step.optional ? (
          <Button
            title={step.skipLabel ?? 'Skip this one'}
            variant="ghost"
            small
            onPress={() => {
              if (i >= steps.length - 1) finish(meta.required ? 'done' : 'skipped');
              else setI(i + 1);
            }}
          />
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

// ----------------------------------------------------------------------------- steps

function buildSteps(section: SectionKey, d: Draft, set: (p: Partial<Draft>) => void): Step[] {
  const first = d.name ? d.name.split(' ')[0] : '';
  switch (section) {
    case 'personal':
      return [
        { id: 'name', nemo: 'First things first!', mood: 'wave', title: 'What should I call you?', valid: (x) => x.name.trim().length > 0, render: () => <Field placeholder="Your first name" value={d.name} onChangeText={(t) => set({ name: t })} autoFocus autoCapitalize="words" returnKeyType="done" /> },
        {
          id: 'age',
          nemo: `Nice to meet you${first ? `, ${first}` : ''}! 😊`,
          title: 'How old are you?',
          sub: 'A range is plenty. It helps me suggest sensible goals.',
          optional: true,
          skipLabel: 'Prefer not to say',
          render: () => <ChipRow options={AGE_RANGES.map((a) => ({ key: a, label: a }))} value={d.ageRange} onChange={(v) => set({ ageRange: v })} />,
        },
        {
          id: 'work',
          nemo: 'This tells me how steady your income usually is.',
          title: 'What’s your work situation?',
          valid: (x) => !!x.employment,
          render: () => <ChipRow options={EMPLOYMENT} value={d.employment} onChange={(v) => set({ employment: v })} />,
        },
        {
          id: 'occupation',
          when: (x) => ['employed', 'self_employed', 'freelancer'].includes(x.employment ?? ''),
          nemo: 'Just so I get the context right.',
          title: 'What do you do?',
          optional: true,
          render: () => <Field placeholder="e.g. Product designer, nurse, shop owner" value={d.occupation ?? ''} onChangeText={(t) => set({ occupation: t })} autoCapitalize="sentences" />,
        },
        {
          id: 'currency',
          nemo: 'Last one for this bit.',
          title: 'Which currency do you use?',
          render: () => (
            <ChipRow
              options={Object.entries(CURRENCIES).map(([k, v]) => ({ key: k, label: v.symbol.trim() === k ? k : `${v.symbol.trim()}  ${k}` }))}
              value={d.currency}
              onChange={(v) => {
                set({ currency: v });
                setCurrency(v);
              }}
            />
          ),
        },
      ];

    case 'income':
      return [
        {
          id: 'amount',
          nemo: d.income.amount ? 'Ooh, nice! Now how often does that land?' : 'Let’s talk about what comes in. Rough numbers are totally fine.',
          mood: d.income.amount ? 'excited' : 'happy',
          title: 'How much do you take home?',
          sub: 'After tax — the amount that actually lands in your account.',
          valid: (x) => (x.income.amount ?? 0) > 0,
          render: () => (
            <View style={{ gap: 18 }}>
              <View style={{ backgroundColor: C.card, borderRadius: R.xl, paddingHorizontal: 20, paddingVertical: 18, borderWidth: 1.5, borderColor: C.line }}>
                <AmountInput value={d.income.amount} onChange={(v) => set({ income: { ...d.income, amount: v } })} autoFocus currency={d.currency} accessibilityLabel="Take-home pay" />
              </View>
              <ChipRow options={FREQUENCIES} value={d.income.frequency} onChange={(v) => set({ income: { ...d.income, frequency: v } })} />
              {d.income.amount && d.income.frequency !== 'monthly' ? (
                <Animated.Text entering={FadeIn} style={{ fontFamily: F.semi, fontSize: 14, color: C.mintInk }}>
                  ≈ {money(monthlyIncome({ ...d, extras: [] }), { c: d.currency })} a month
                </Animated.Text>
              ) : null}
            </View>
          ),
        },
        {
          id: 'source',
          nemo: 'Got it. Where does it come from?',
          title: 'Your main income source',
          valid: (x) => !!x.income.source,
          render: () => (
            <View style={{ gap: 16 }}>
              <ChipRow options={INCOME_SOURCES} value={d.income.source} onChange={(v) => set({ income: { ...d.income, source: v } })} />
              <Field label="Employer or client (optional)" placeholder={d.income.source === 'salary' ? 'e.g. Acme Technologies' : 'e.g. My design studio'} value={d.income.label ?? ''} onChangeText={(t) => set({ income: { ...d.income, label: t } })} />
            </View>
          ),
        },
        {
          id: 'extras',
          nemo: 'Side income counts too — rent, freelance gigs, tutoring…',
          title: 'Any other money coming in?',
          render: () => <ExtrasEditor d={d} set={set} />,
        },
      ];

    case 'expenses':
      return [
        {
          id: 'expenses',
          nemo: 'Ballpark is perfect. Skip anything that doesn’t apply — or let me estimate.',
          title: 'What do you spend in a typical month?',
          render: () => <ExpensesEditor d={d} set={set} />,
        },
      ];

    case 'savings':
      return [
        {
          id: 'savings',
          nemo: d.savings ? 'That’s a solid cushion. Proud of you!' : 'This stays private — it just helps me plan with you.',
          mood: d.savings ? 'proud' : 'happy',
          title: 'How much do you have saved right now?',
          sub: 'Bank savings, FDs, cash you could reach in an emergency.',
          optional: true,
          skipLabel: 'I’d rather not say',
          render: () => (
            <View style={{ backgroundColor: C.card, borderRadius: R.xl, paddingHorizontal: 20, paddingVertical: 18, borderWidth: 1.5, borderColor: C.line }}>
              <AmountInput value={d.savings} onChange={(v) => set({ savings: v })} autoFocus currency={d.currency} accessibilityLabel="Current savings" />
            </View>
          ),
        },
        {
          id: 'debt',
          nemo: d.hasDebt ? 'Thanks for being honest. We’ll tackle it together.' : 'No judgement here — almost everyone has some.',
          mood: d.hasDebt ? 'neutral' : 'happy',
          title: 'Do you have any loans or credit card debt?',
          valid: (x) => x.hasDebt !== undefined,
          render: () => (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Choice label="Yes" selected={d.hasDebt === true} onPress={() => set({ hasDebt: true })} />
                </View>
                <View style={{ flex: 1 }}>
                  <Choice label="No" selected={d.hasDebt === false} onPress={() => set({ hasDebt: false })} />
                </View>
              </View>
              {d.hasDebt ? (
                <Animated.View entering={FadeIn} style={{ gap: 12, marginTop: 6 }}>
                  <AmountRow label="Total you still owe" value={d.debtTotal} onChange={(v) => set({ debtTotal: v })} currency={d.currency} />
                  <AmountRow label="You repay each month (EMIs)" value={d.monthlyRepayment} onChange={(v) => set({ monthlyRepayment: v })} currency={d.currency} />
                </Animated.View>
              ) : null}
            </View>
          ),
        },
        {
          id: 'commitments',
          nemo: 'Anything else that leaves every month, no matter what?',
          title: 'Other regular commitments',
          sub: 'SIPs, insurance premiums, money you send family…',
          render: () => <CommitmentsEditor d={d} set={set} />,
        },
      ];

    case 'goals':
      return [
        {
          id: 'goals',
          nemo: d.goals.length ? `${d.goals.length} goal${d.goals.length > 1 ? 's' : ''} — I love it. Anything else?` : 'Now the fun part. What are we working towards?',
          mood: d.goals.length ? 'celebrate' : 'excited',
          title: 'What do you want to achieve?',
          sub: 'Pick as many as you like.',
          valid: (x) => x.goals.length > 0,
          render: () => (
            <View style={{ gap: 10 }}>
              {GOALS.map((g) => (
                <Choice key={g.key} label={g.label} emoji={g.emoji} selected={d.goals.includes(g.key)} onPress={() => set({ goals: d.goals.includes(g.key) ? d.goals.filter((x) => x !== g.key) : [...d.goals, g.key] })} />
              ))}
            </View>
          ),
        },
        {
          id: 'big',
          when: (x) => x.goals.includes('major_purchase'),
          nemo: 'Ooh, something big! Tell me more and I’ll track it for you.',
          mood: 'excited',
          title: 'What are you saving for?',
          optional: true,
          render: () => <BigGoalEditor d={d} set={set} />,
        },
        {
          id: 'challenges',
          nemo: 'Be honest — it helps me help you.',
          title: 'What feels hardest right now?',
          optional: true,
          render: () => (
            <View style={{ gap: 10 }}>
              {CHALLENGES.map((g) => (
                <Choice key={g.key} label={g.label} selected={d.challenges.includes(g.key)} onPress={() => set({ challenges: d.challenges.includes(g.key) ? d.challenges.filter((x) => x !== g.key) : [...d.challenges, g.key] })} />
              ))}
            </View>
          ),
        },
      ];
  }
}

// ----------------------------------------------------------------------------- editors

function AmountRow({ label, value, onChange, currency }: { label: string; value?: number; onChange: (n?: number) => void; currency: string }) {
  return (
    <View style={{ backgroundColor: C.card, borderRadius: R.lg, padding: 14, borderWidth: 1.5, borderColor: C.line, gap: 6 }}>
      <Txt v="label">{label}</Txt>
      <AmountInput size="md" value={value} onChange={onChange} currency={currency} accessibilityLabel={label} />
    </View>
  );
}

function ExtrasEditor({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) {
  const update = (i: number, p: Partial<Draft['extras'][number]>) => set({ extras: d.extras.map((e, j) => (j === i ? { ...e, ...p } : e)) });
  return (
    <View style={{ gap: 12 }}>
      {d.extras.map((e, i) => (
        <Animated.View key={i} entering={FadeIn} style={{ backgroundColor: C.card, borderRadius: R.lg, padding: 14, borderWidth: 1.5, borderColor: C.line, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TextInput value={e.label} onChangeText={(t) => update(i, { label: t })} placeholder="e.g. Freelance design" placeholderTextColor={C.ink3} style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.ink, padding: 0, outlineStyle: 'none' } as any} />
            <Pressable onPress={() => set({ extras: d.extras.filter((_, j) => j !== i) })} hitSlop={10} accessibilityLabel="Remove">
              <X size={18} color={C.ink3} />
            </Pressable>
          </View>
          <AmountInput size="md" value={e.amount || undefined} onChange={(v) => update(i, { amount: v ?? 0 })} currency={d.currency} />
          <ChipRow
            options={[
              { key: 'monthly', label: 'Monthly' },
              { key: 'irregular', label: 'On and off' },
            ]}
            value={e.frequency}
            onChange={(v) => update(i, { frequency: v })}
          />
        </Animated.View>
      ))}
      <PressScale onPress={() => set({ extras: [...d.extras, { label: '', amount: 0, frequency: 'monthly', source: 'freelance' }] })} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 54, borderRadius: R.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.ink3 }}>
        <Plus size={18} color={C.ink} />
        <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.ink }}>{d.extras.length ? 'Add another' : 'Add side income'}</Text>
      </PressScale>
      {!d.extras.length ? <Hint>No side income? Just tap “Save & continue”.</Hint> : null}
    </View>
  );
}

function ExpensesEditor({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) {
  const income = monthlyIncome(d);
  const total = Object.values(d.expenses).reduce<number>((s, v) => s + (v ?? 0), 0);
  const left = income - total;
  const estimate = () => {
    if (!income) return toast({ title: 'Add your income first', body: 'I base the estimate on what you earn.', tone: 'info' });
    const next: Record<string, number> = { ...(d.expenses as any) };
    for (const f of EXPENSE_FIELDS) if (next[f.key] == null) next[f.key] = Math.round((income * f.typical) / 100) * 100;
    set({ expenses: next });
    haptic('success');
  };
  return (
    <View style={{ gap: 10 }}>
      {/* Live allocation: the jar drains as costs are added */}
      {income > 0 ? (
        <View style={{ borderRadius: R.xl, overflow: 'hidden', borderWidth: 1, borderColor: '#F3E6C8', marginBottom: 6 }}>
          <LinearGradient colors={['#FFF3D1', '#FFFBF2']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.displayItalic, fontSize: 14, color: C.ink2 }}>{left >= 0 ? 'left each month' : 'over your income by'}</Text>
              <Amount value={Math.abs(left)} size={30} color={left >= 0 ? C.ink : C.coral} animate={false} />
              <Text style={{ fontFamily: F.semi, fontSize: 12, color: C.ink2, marginTop: 4 }}>
                {money(total, { c: d.currency })} of {money(income, { c: d.currency })} planned
              </Text>
            </View>
            <CoinJar level={Math.max(0, left) / income} width={70} tone={left < 0 ? 'empty' : left / income < 0.15 ? 'warn' : 'good'} label={`${Math.max(0, Math.round((left / income) * 100))}%`} />
          </LinearGradient>
        </View>
      ) : null}
      <PressScale onPress={estimate} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: R.lg, backgroundColor: C.sunTint }}>
        <Sparkles size={18} color="#8A6410" />
        <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, color: '#6B5214' }}>Not sure? Fill the blanks with typical estimates</Text>
      </PressScale>
      {EXPENSE_FIELDS.map((f) => (
        <View key={f.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: R.lg, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1.5, borderColor: d.expenses[f.key] != null ? cat(f.key).tint : C.lineSoft }}>
          <CatIcon category={f.key} size={38} />
          <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14.5, color: C.ink }}>{f.label}</Text>
          <AmountInput size="sm" value={d.expenses[f.key]} onChange={(v) => set({ expenses: { ...d.expenses, [f.key]: v } })} currency={d.currency} style={{ width: 120 }} accessibilityLabel={f.label} />
        </View>
      ))}
    </View>
  );
}

function CommitmentsEditor({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) {
  const add = (label = '') => set({ commitments: [...d.commitments, { label, amount: 0 }] });
  const update = (i: number, p: Partial<{ label: string; amount: number }>) => set({ commitments: d.commitments.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const suggestions = ['SIP / investments', 'Insurance premium', 'Family support', 'School fees'].filter((s) => !d.commitments.some((c) => c.label === s));
  return (
    <View style={{ gap: 12 }}>
      {d.commitments.map((c, i) => (
        <Animated.View key={i} entering={FadeIn} style={{ backgroundColor: C.card, borderRadius: R.lg, padding: 14, borderWidth: 1.5, borderColor: C.line, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TextInput value={c.label} onChangeText={(t) => update(i, { label: t })} placeholder="What is it?" placeholderTextColor={C.ink3} style={{ flex: 1, fontFamily: F.semi, fontSize: 15, color: C.ink, padding: 0, outlineStyle: 'none' } as any} />
            <Pressable onPress={() => set({ commitments: d.commitments.filter((_, j) => j !== i) })} hitSlop={10} accessibilityLabel="Remove">
              <X size={18} color={C.ink3} />
            </Pressable>
          </View>
          <AmountInput size="md" value={c.amount || undefined} onChange={(v) => update(i, { amount: v ?? 0 })} currency={d.currency} />
        </Animated.View>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {suggestions.map((s) => (
          <PressScale key={s} onPress={() => add(s)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 40, borderRadius: R.pill, backgroundColor: C.card, borderWidth: 1.5, borderColor: C.line }}>
            <Plus size={14} color={C.ink} />
            <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.ink }}>{s}</Text>
          </PressScale>
        ))}
        <PressScale onPress={() => add()} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 40, borderRadius: R.pill, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.ink3 }}>
          <Plus size={14} color={C.ink} />
          <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.ink }}>Something else</Text>
        </PressScale>
      </View>
      {!d.commitments.length ? <Hint>Nothing else? That’s great — tap “Save & continue”.</Hint> : null}
    </View>
  );
}

const BIG_EMOJI = ['🏡', '🚗', '💻', '✈️', '💍', '🎓', '📱', '🛟'];
function BigGoalEditor({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) {
  const g = d.bigGoal ?? { name: '', emoji: '🏡' };
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {BIG_EMOJI.map((e) => (
          <PressScale key={e} hapticKind="select" onPress={() => set({ bigGoal: { ...g, emoji: e } })} style={{ width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: g.emoji === e ? C.mintTint : C.card, borderWidth: 1.5, borderColor: g.emoji === e ? C.mintDeep : C.line }}>
            <Text style={{ fontSize: 24 }}>{e}</Text>
          </PressScale>
        ))}
      </View>
      <Field placeholder="e.g. A new laptop" value={g.name} onChangeText={(t) => set({ bigGoal: { ...g, name: t } })} />
      <AmountRow label="How much will it cost?" value={g.target} onChange={(v) => set({ bigGoal: { ...g, target: v } })} currency={d.currency} />
    </View>
  );
}
