import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeInUp, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Keyboard, Mic, Send, Square, Volume2, VolumeX } from 'lucide-react-native';
import { Nemo, type NemoMood } from '@/components/nemo/Nemo';
import { SectionProgress } from '@/components/OnboardingKit';
import { Button, IconButton, PressScale, Txt, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { AGE_RANGES, CHALLENGES, EMPLOYMENT, EXPENSE_FIELDS, GOALS, SECTIONS, saveSection, useEnsureDraft, useOnboarding, type Draft, type SectionKey } from '@/lib/onboarding';
import { money } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { speak, stopSpeaking, useVoiceInput } from '@/lib/voice';
import { C, F, R, shadow } from '@/theme';

type Row = { label: string; value: string };

export default function VoiceOnboarding() {
  const { section } = useLocalSearchParams<{ section: SectionKey }>();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { draft, set } = useOnboarding();
  const ready = useEnsureDraft();
  const v = useVoiceInput();
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [parsing, setParsing] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const idx = SECTIONS.findIndex((s) => s.key === section);
  const meta = SECTIONS[idx];

  useEffect(() => {
    setRows(null);
    setTranscript('');
    if (!meta) return;
    if (!muted) {
      const t = setTimeout(() => speak(meta.voicePrompt, { onStart: () => setSpeaking(true), onDone: () => setSpeaking(false) }), 400);
      return () => {
        clearTimeout(t);
        stopSpeaking();
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  if (!meta || !ready) return null;

  const interpret = async (text: string) => {
    setTranscript(text);
    setParsing(true);
    try {
      const r = await api<{ values: any }>('/onboarding/parse', { body: { section, transcript: text } });
      const { patch, rows: out } = apply(section, r.values, draft);
      set(patch);
      if (!out.length) {
        haptic('warning');
        v.setError('I didn’t catch any details in that. Try mentioning amounts or names — or type it.');
        v.setState('error');
        setRows(null);
      } else {
        haptic('success');
        setRows(out);
        if (!muted) speak('Here’s what I got. Does that look right?', { onStart: () => setSpeaking(true), onDone: () => setSpeaking(false) });
      }
    } catch (e: any) {
      v.setError(e.message);
      v.setState('error');
    } finally {
      setParsing(false);
    }
  };

  const onMic = async () => {
    if (v.state === 'listening') {
      haptic('medium');
      const text = await v.stop();
      if (text) await interpret(text);
    } else {
      haptic('light');
      stopSpeaking();
      setSpeaking(false);
      setRows(null);
      await v.start();
    }
  };

  const confirm = async () => {
    setSaving(true);
    try {
      await saveSection(section, useOnboarding.getState().draft, 'done');
      const fresh = await api('/me');
      qc.setQueryData(['me'], fresh);
      const me: any = fresh;
      const statuses = { ...(me?.profile?.onboarding?.sections ?? {}), [section]: 'done' };
      const next = SECTIONS.find((s) => statuses[s.key] !== 'done' && statuses[s.key] !== 'skipped');
      haptic('success');
      router.replace(me?.profile?.onboarding?.completed ? '/onboarding' : next ? `/onboarding/voice?section=${next.key}` : '/onboarding/done');
    } catch (e: any) {
      toast({ title: 'Couldn’t save', body: e.message, tone: 'warn' });
    } finally {
      setSaving(false);
    }
  };

  const mood: NemoMood = v.state === 'listening' ? 'listening' : v.state === 'transcribing' || parsing ? 'thinking' : v.state === 'error' || v.state === 'denied' ? 'concerned' : rows ? 'proud' : speaking ? 'talking' : 'happy';
  const status = v.state === 'listening' ? 'Listening… tap when you’re done' : v.state === 'transcribing' ? 'Turning that into words…' : parsing ? 'Making sense of it…' : rows ? 'Here’s what I heard' : 'Tap the mic and answer out loud';

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.paper }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <IconButton
          label="Back"
          onPress={() => {
            stopSpeaking();
            void v.cancel();
            if (router.canGoBack()) router.back();
            else router.replace('/onboarding');
          }}
        >
          <ArrowLeft size={20} color={C.ink} />
        </IconButton>
        <SectionProgress total={SECTIONS.length} current={idx} fraction={rows ? 0.8 : 0.3} />
        <IconButton
          label={muted ? 'Unmute Nemo' : 'Mute Nemo'}
          onPress={() => {
            setMuted((m) => !m);
            stopSpeaking();
            setSpeaking(false);
          }}
        >
          {muted ? <VolumeX size={18} color={C.ink} /> : <Volume2 size={18} color={C.ink} />}
        </IconButton>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 30, flexGrow: 1 }}>
        <Txt v="eyebrow" color={C.mintDeep} style={{ marginTop: 18 }}>
          {meta.emoji} {meta.title} · voice
        </Txt>
        <Animated.View key={section} entering={FadeInDown.duration(380)}>
          <Txt v="h2" style={{ marginTop: 10, fontSize: 23, lineHeight: 30 }}>
            {meta.voicePrompt}
          </Txt>
        </Animated.View>

        <View style={{ alignItems: 'center', marginTop: 18 }}>
          <Rings active={v.state === 'listening'} />
          <Nemo size={rows ? 140 : 190} mood={mood} level={v.level} speaking={speaking} />
          <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.ink2, marginTop: 6 }}>{status}</Text>
        </View>

        {transcript ? (
          <Animated.View entering={FadeIn} style={{ alignSelf: 'flex-end', maxWidth: '88%', backgroundColor: C.ink, borderRadius: 18, borderBottomRightRadius: 6, padding: 12, marginTop: 16 }}>
            <Text style={{ fontFamily: F.body, fontSize: 14.5, lineHeight: 20, color: '#fff' }}>“{transcript}”</Text>
          </Animated.View>
        ) : null}

        {v.error && (v.state === 'error' || v.state === 'denied') ? (
          <Animated.View entering={FadeInUp} style={{ marginTop: 14, backgroundColor: C.coralTint, borderRadius: R.md, padding: 14 }}>
            <Text style={{ fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: '#8E2C22' }}>{v.error}</Text>
          </Animated.View>
        ) : null}

        {rows ? (
          <Animated.View entering={FadeInUp.springify()} style={{ marginTop: 16, backgroundColor: C.card, borderRadius: R.xl, padding: 6, borderWidth: 1, borderColor: C.lineSoft, ...shadow(1) }}>
            {rows.map((r, i) => (
              <View key={r.label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingHorizontal: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.lineSoft }}>
                <Text style={{ fontFamily: F.body, fontSize: 14, color: C.ink2 }}>{r.label}</Text>
                <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.ink, flexShrink: 1, textAlign: 'right' }}>{r.value}</Text>
              </View>
            ))}
          </Animated.View>
        ) : null}

        {typing && !rows ? (
          <Animated.View entering={FadeIn} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 16, backgroundColor: C.card, borderRadius: R.lg, padding: 10, borderWidth: 1.5, borderColor: C.line }}>
            <TextInput
              value={typed}
              onChangeText={setTyped}
              multiline
              autoFocus
              placeholder="Type your answer the way you’d say it…"
              placeholderTextColor={C.ink3}
              style={{ flex: 1, fontFamily: F.body, fontSize: 15, color: C.ink, minHeight: 44, maxHeight: 120, padding: 6, outlineStyle: 'none' } as any}
            />
            <IconButton
              label="Send"
              tone="ink"
              onPress={() => {
                if (typed.trim()) {
                  void interpret(typed.trim());
                  setTyped('');
                }
              }}
            >
              <Send size={17} color="#fff" />
            </IconButton>
          </Animated.View>
        ) : null}
      </ScrollView>

      <View style={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 14, gap: 8 }}>
        {rows ? (
          <>
            <Button title="Looks right" onPress={confirm} loading={saving} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="Say it again" variant="secondary" small style={{ flex: 1 }} onPress={onMic} />
              <Button title="Edit details" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push(`/onboarding/${section}`)} />
            </View>
          </>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
            <IconButton label="Type instead" onPress={() => setTyping((t) => !t)}>
              <Keyboard size={19} color={C.ink} />
            </IconButton>
            <MicButton listening={v.state === 'listening'} busy={v.state === 'transcribing' || parsing} onPress={onMic} />
            <Pressable onPress={() => router.push(`/onboarding/${section}`)} hitSlop={10} style={{ width: 42, alignItems: 'center' }} accessibilityRole="button" accessibilityLabel="Answer with taps instead">
              <Text style={{ fontFamily: F.semi, fontSize: 12, color: C.ink2, textAlign: 'center' }}>Use{'\n'}taps</Text>
            </Pressable>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function MicButton({ listening, busy, onPress }: { listening: boolean; busy: boolean; onPress: () => void }) {
  return (
    <PressScale
      onPress={busy ? undefined : onPress}
      hapticKind={false}
      accessibilityRole="button"
      accessibilityLabel={listening ? 'Stop recording' : 'Start recording'}
      style={{ width: 78, height: 78, borderRadius: 39, alignItems: 'center', justifyContent: 'center', backgroundColor: listening ? C.coral : C.ink, opacity: busy ? 0.5 : 1, ...shadow(2) }}
    >
      {listening ? <Square size={26} color="#fff" fill="#fff" /> : <Mic size={30} color="#fff" />}
    </PressScale>
  );
}

function Rings({ active }: { active: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = active ? withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1, false) : withTiming(0, { duration: 200 });
  }, [active, t]);
  const a = useAnimatedStyle(() => ({ opacity: active ? (1 - t.value) * 0.5 : 0, transform: [{ scale: 0.7 + t.value * 0.6 }] }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 10, width: 200, height: 200, borderRadius: 100, borderWidth: 3, borderColor: C.mint }, a]} />;
}

// --------------------------------------------------------------------------- mapping

const label = (list: { key: string; label: string }[], k?: string | null) => list.find((x) => x.key === k)?.label ?? k ?? '';

function apply(section: SectionKey, v: any, d: Draft): { patch: Partial<Draft>; rows: Row[] } {
  const rows: Row[] = [];
  const patch: Partial<Draft> = {};
  const c = d.currency;
  switch (section) {
    case 'personal':
      if (v.name) {
        patch.name = v.name;
        rows.push({ label: 'Name', value: v.name });
      }
      if (v.ageRange && AGE_RANGES.includes(v.ageRange)) {
        patch.ageRange = v.ageRange;
        rows.push({ label: 'Age', value: v.ageRange });
      }
      if (v.employment) {
        patch.employment = v.employment;
        rows.push({ label: 'Work', value: label(EMPLOYMENT, v.employment) });
      }
      if (v.occupation) {
        patch.occupation = v.occupation;
        rows.push({ label: 'Occupation', value: v.occupation });
      }
      break;
    case 'income':
      if (v.amount) {
        patch.income = { amount: v.amount, frequency: v.frequency ?? 'monthly', source: v.source ?? 'salary', label: v.label ?? d.income.label };
        rows.push({ label: 'Take-home', value: `${money(v.amount, { c })} ${v.frequency && v.frequency !== 'monthly' ? v.frequency : 'a month'}` });
        if (v.label) rows.push({ label: 'From', value: v.label });
      }
      if (Array.isArray(v.additional) && v.additional.length) {
        patch.extras = v.additional.filter((x: any) => x.amount > 0).map((x: any) => ({ label: x.label ?? 'Side income', amount: x.amount, frequency: x.frequency ?? 'monthly', source: x.source ?? 'other_income' }));
        for (const x of patch.extras!) rows.push({ label: x.label, value: money(x.amount, { c }) });
      }
      break;
    case 'expenses': {
      const exp = { ...d.expenses };
      for (const f of EXPENSE_FIELDS)
        if (typeof v[f.key] === 'number' && v[f.key] > 0) {
          exp[f.key] = v[f.key];
          rows.push({ label: f.label, value: money(v[f.key], { c }) });
        }
      patch.expenses = exp;
      break;
    }
    case 'savings':
      if (typeof v.current === 'number') {
        patch.savings = v.current;
        rows.push({ label: 'Savings', value: money(v.current, { c }) });
      }
      if (typeof v.debtTotal === 'number' || typeof v.monthlyRepayment === 'number') {
        patch.hasDebt = (v.debtTotal ?? 0) > 0 || (v.monthlyRepayment ?? 0) > 0;
        patch.debtTotal = v.debtTotal ?? undefined;
        patch.monthlyRepayment = v.monthlyRepayment ?? undefined;
        if (v.debtTotal) rows.push({ label: 'Debt', value: money(v.debtTotal, { c }) });
        if (v.monthlyRepayment) rows.push({ label: 'Repayments', value: `${money(v.monthlyRepayment, { c })}/mo` });
      }
      if (Array.isArray(v.commitments) && v.commitments.length) {
        patch.commitments = v.commitments.filter((x: any) => x.amount > 0);
        for (const x of patch.commitments!) rows.push({ label: x.label, value: `${money(x.amount, { c })}/mo` });
      }
      break;
    case 'goals':
      if (Array.isArray(v.goals) && v.goals.length) {
        patch.goals = v.goals.filter((g: string) => GOALS.some((x) => x.key === g));
        rows.push({ label: 'Goals', value: patch.goals!.map((g) => label(GOALS, g)).join(', ') });
      }
      if (Array.isArray(v.challenges) && v.challenges.length) {
        patch.challenges = v.challenges.filter((g: string) => CHALLENGES.some((x) => x.key === g));
        rows.push({ label: 'Challenges', value: patch.challenges!.map((g) => label(CHALLENGES, g)).join(', ') });
      }
      break;
  }
  return { patch, rows };
}
