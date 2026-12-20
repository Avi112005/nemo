import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeInUp, LinearTransition, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Check, CircleCheck, Copy, FileText, Lock, ScanLine, ShieldCheck, Upload } from 'lucide-react-native';
import { Nemo, type NemoMood } from '@/components/nemo/Nemo';
import { Button, CatIcon, IconButton, PressScale, Txt, toast } from '@/components/ui';
import { AmountInput } from '@/components/OnboardingKit';
import { api, upload, ApiError } from '@/lib/api';
import { invalidateMoney } from '@/lib/queries';
import { money, shortDate } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { C, CAT, EXPENSE_CATS, F, INCOME_CATS, R, cat, shadow } from '@/theme';

type PTx = { id: string; date: string; description: string; amount: number; type: 'income' | 'expense'; category: string; confidence: 'high' | 'low'; include: boolean; duplicate?: boolean };
type Result = {
  id: string;
  filename: string;
  pages: number;
  size: number;
  preview: string | null;
  parsed: { bank: string | null; periodStart: string | null; periodEnd: string | null; openingBalance: number | null; closingBalance: number | null; transactions: PTx[]; balanceCheck: { ok: boolean; expected: number; got: number } | null; method: string };
  summary: { income: number; expenses: number; count: number; detectedSalary: { amount: number; description: string } | null };
};
type Phase = 'pick' | 'processing' | 'review' | 'error' | 'done';

const STAGES = ['Uploading securely', 'Reading the pages', 'Finding transactions', 'Sorting into categories', 'Checking against your balance'];

export default function StatementScreen() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [phase, setPhase] = useState<Phase>('pick');
  const [file, setFile] = useState<{ name: string; size?: number } | null>(null);
  const [stage, setStage] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [txs, setTxs] = useState<PTx[]>([]);
  const [err, setErr] = useState<{ message: string; code?: string } | null>(null);
  const [filter, setFilter] = useState<'all' | 'review' | 'income' | 'expense'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [useSalary, setUseSalary] = useState(true);
  const [useEstimates, setUseEstimates] = useState(true);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState(0);
  const [expensesDone, setExpensesDone] = useState(true);
  const [hasIncome, setHasIncome] = useState(true);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    api('/me').then((m) => setExpensesDone(m.profile?.onboarding?.sections?.expenses === 'done')).catch(() => {});
    api<any[]>('/incomes').then((r) => setHasIncome(r.length > 0)).catch(() => {});
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const run = async (job: () => Promise<Result>, f: { name: string; size?: number }) => {
    setFile(f);
    setPhase('processing');
    setStage(0);
    setErr(null);
    haptic('light');
    const started = Date.now();
    timer.current = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 650);
    try {
      const r = await job();
      // Let the stages finish visibly — it's reassuring to see the work happen.
      const wait = Math.max(0, 2900 - (Date.now() - started));
      await new Promise((res) => setTimeout(res, wait));
      if (timer.current) clearInterval(timer.current);
      setStage(STAGES.length);
      setResult(r);
      setTxs(r.parsed.transactions);
      haptic('success');
      setTimeout(() => setPhase('review'), 450);
    } catch (e) {
      if (timer.current) clearInterval(timer.current);
      const ae = e as ApiError;
      haptic('error');
      setErr({ message: ae.message, code: ae.code });
      setPhase('error');
    }
  };

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    if (a.size && a.size > 10 * 1024 * 1024) {
      setFile({ name: a.name, size: a.size });
      setErr({ message: 'That file is over 10 MB. Try exporting just the latest month.', code: 'too_large' });
      setPhase('error');
      return;
    }
    void run(() => upload<Result>('/statements', { uri: a.uri, name: a.name, mimeType: a.mimeType, file: (a as any).file }), { name: a.name, size: a.size });
  };
  const sample = () => run(() => api<Result>('/statements/sample', { method: 'POST', timeout: 60000 }), { name: 'Harbor-Bank-sample-statement.pdf' });

  const counts = useMemo(
    () => ({
      review: txs.filter((t) => t.confidence === 'low' && !t.duplicate).length,
      duplicates: txs.filter((t) => t.duplicate && !t.include).length,
      income: txs.filter((t) => t.include && t.type === 'income').reduce((s, t) => s + t.amount, 0),
      expense: txs.filter((t) => t.include && t.type === 'expense').reduce((s, t) => s + t.amount, 0),
      included: txs.filter((t) => t.include).length,
    }),
    [txs],
  );
  const shown = txs.filter((t) => (filter === 'all' ? true : filter === 'review' ? t.confidence === 'low' && !t.duplicate : t.type === filter));
  const update = (id: string, p: Partial<PTx>) => setTxs((xs) => xs.map((t) => (t.id === id ? { ...t, ...p, confidence: p.category ? 'high' : t.confidence } : t)));

  const confirm = async () => {
    if (!result) return;
    setImporting(true);
    try {
      const salary = useSalary && result.summary.detectedSalary && !hasIncome ? { amount: result.summary.detectedSalary.amount, label: result.summary.detectedSalary.description.split('·')[0].trim() } : null;
      const r = await api(`/statements/${result.id}/confirm`, { body: { transactions: txs.map(({ date, description, amount, type, category, include }) => ({ date, description, amount, type, category, include })), salary } });
      // Combine with onboarding: statement totals become monthly estimates if the user hasn't given any.
      if (useEstimates && !expensesDone) {
        const by: Record<string, number> = {};
        // Rows already in Nemo are still part of what these months cost.
        const span = monthsCovered(result.parsed.periodStart, result.parsed.periodEnd);
        for (const t of txs) if ((t.include || t.duplicate) && t.type === 'expense') by[t.category] = (by[t.category] ?? 0) + t.amount / span;
        const { debt, ...rest } = by;
        const rounded = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, Math.round(v / 100) * 100]));
        const me = await api('/me');
        const body: any = { plannedExpenses: rounded, onboarding: { sections: { expenses: 'done' } } };
        // EMIs seen on the statement become the monthly loan repayment if we don't have one yet.
        if (debt && !me.profile?.debt?.monthlyRepayment) body.debt = { ...(me.profile?.debt ?? {}), monthlyRepayment: Math.round(debt) };
        await api('/profile', { method: 'PATCH', body });
      }
      if (salary) await api('/profile', { method: 'PATCH', body: { onboarding: { sections: { income: 'done' } } } });
      await invalidateMoney(qc);
      await qc.invalidateQueries({ queryKey: ['statements'] });
      setImported(r.imported);
      haptic('success');
      setPhase('done');
    } catch (e: any) {
      toast({ title: 'Import failed', body: e.message, tone: 'warn' });
    } finally {
      setImporting(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace(from === 'app' ? '/(tabs)' : '/onboarding'));
  const nemoMood: NemoMood = phase === 'processing' ? 'thinking' : phase === 'error' ? 'concerned' : phase === 'done' ? 'celebrate' : phase === 'review' ? 'proud' : 'happy';

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton label="Back" onPress={back}>
          <ArrowLeft size={20} color={C.ink} />
        </IconButton>
        <Txt v="eyebrow">Bank statement</Txt>
        <View style={{ width: 42 }} />
      </View>

      {phase === 'pick' && (
        <ScrollView contentContainerStyle={{ padding: 22, paddingBottom: insets.bottom + 30 }}>
          <View style={{ alignItems: 'center', marginTop: 4 }}>
            <Nemo size={130} mood="happy" />
          </View>
          <Txt v="h1" center style={{ marginTop: 6 }}>
            Let me read your statement
          </Txt>
          <Txt v="body" center color={C.ink2} style={{ marginTop: 8, paddingHorizontal: 10 }}>
            I’ll pull out every transaction, sort it into categories and show you what I found before anything is saved.
          </Txt>
          <PressScale onPress={pick} accessibilityLabel="Choose a PDF statement" style={{ marginTop: 22, borderRadius: R.xl, borderWidth: 2, borderStyle: 'dashed', borderColor: C.mintDeep, backgroundColor: C.mintWash, paddingVertical: 30, alignItems: 'center', gap: 10 }}>
            <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' }}>
              <Upload size={26} color={C.mintInk} />
            </View>
            <Text style={{ fontFamily: F.bold, fontSize: 16, color: C.ink }}>Choose a PDF statement</Text>
            <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2 }}>Digital PDF from your bank · up to 10 MB</Text>
          </PressScale>
          <View style={{ marginTop: 18, gap: 10 }}>
            <Tip icon={<ScanLine size={16} color={C.ink2} />} text="Use the PDF your bank emails or lets you download. Photos and scans can’t be read." />
            <Tip icon={<Lock size={16} color={C.ink2} />} text="Password-protected? Open it once and save a copy without the password." />
            <Tip icon={<ShieldCheck size={16} color={C.ink2} />} text="The file is only used to read transactions. You review everything before it’s saved." />
          </View>
          <Pressable onPress={sample} style={{ alignItems: 'center', marginTop: 22, padding: 8 }} accessibilityRole="button">
            <Text style={{ fontFamily: F.semi, fontSize: 14, color: C.ink2 }}>
              No statement handy? <Text style={{ color: C.mintInk, fontFamily: F.bold, textDecorationLine: 'underline' }}>Try a sample one</Text>
            </Text>
          </Pressable>
        </ScrollView>
      )}

      {phase === 'processing' && (
        <ScrollView contentContainerStyle={{ padding: 22 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 4, marginTop: 10 }}>
            <ScanDoc />
            <Nemo size={104} mood={nemoMood} style={{ marginLeft: -18 }} />
          </View>
          <FileCard name={file?.name ?? ''} size={file?.size} preview={result?.preview ?? null} pages={result?.pages} />
          <View style={{ marginTop: 22, gap: 14 }}>
            {STAGES.map((s, i) => (
              <Animated.View key={s} entering={FadeInDown.delay(i * 60)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: i <= stage ? 1 : 0.35 }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: i < stage ? C.mintDeep : C.card, borderWidth: i < stage ? 0 : 1.5, borderColor: i === stage ? C.mintDeep : C.line }}>
                  {i < stage ? <Check size={15} color="#fff" strokeWidth={3} /> : i === stage ? <PulseDot /> : null}
                </View>
                <Text style={{ fontFamily: i === stage ? F.bold : F.semi, fontSize: 15, color: C.ink }}>{s}</Text>
              </Animated.View>
            ))}
          </View>
        </ScrollView>
      )}

      {phase === 'error' && (
        <ScrollView contentContainerStyle={{ padding: 22, alignItems: 'stretch' }}>
          <View style={{ alignItems: 'center', marginTop: 10 }}>
            <Nemo size={130} mood="concerned" />
          </View>
          {file ? <FileCard name={file.name} size={file.size} preview={null} failed /> : null}
          <Animated.View entering={FadeInUp} style={{ marginTop: 18, backgroundColor: C.coralTint, borderRadius: R.lg, padding: 16, flexDirection: 'row', gap: 12 }}>
            <AlertTriangle size={20} color="#B63A2E" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#8E2C22' }}>{ERR_TITLE[err?.code ?? ''] ?? 'I couldn’t process that file'}</Text>
              <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: '#8E2C22', marginTop: 4 }}>{err?.message}</Text>
            </View>
          </Animated.View>
          <View style={{ gap: 10, marginTop: 22 }}>
            <Button title="Try another file" onPress={pick} />
            <Button title={from === 'app' ? 'Add transactions manually' : 'Skip — I’ll answer the questions instead'} variant="ghost" onPress={() => (from === 'app' ? router.replace('/tx/new') : back())} />
          </View>
        </ScrollView>
      )}

      {phase === 'review' && result && (
        <>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 150 }}>
            <Animated.View entering={FadeIn} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Nemo size={78} mood="proud" shadow={false} />
              <View style={{ flex: 1 }}>
                <Txt v="h2">I found {txs.length} transactions</Txt>
                <Txt v="bodySm" style={{ marginTop: 2 }}>
                  {result.parsed.bank ? `${result.parsed.bank} · ` : ''}
                  {result.parsed.periodStart && result.parsed.periodEnd ? `${shortDate(result.parsed.periodStart)} – ${shortDate(result.parsed.periodEnd)}` : result.filename}
                </Txt>
              </View>
            </Animated.View>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              {result.preview ? (
                <View style={{ width: 92, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' }}>
                  <Image source={{ uri: result.preview }} style={{ width: 92, height: 130 }} resizeMode="cover" accessibilityLabel="Statement first page preview" />
                </View>
              ) : null}
              <View style={{ flex: 1, gap: 10 }}>
                <Stat label="Money in" value={money(counts.income)} color={C.mintDeep} />
                <Stat label="Money out" value={money(counts.expense)} color={C.ink} />
              </View>
            </View>

            {result.parsed.balanceCheck ? (
              <View style={{ marginTop: 12, flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: R.md, backgroundColor: result.parsed.balanceCheck.ok ? C.mintWash : C.sunTint }}>
                {result.parsed.balanceCheck.ok ? <CircleCheck size={18} color={C.mintDeep} /> : <AlertTriangle size={18} color="#8A6410" />}
                <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 13, lineHeight: 18, color: result.parsed.balanceCheck.ok ? C.mintInk : '#6B5214' }}>
                  {result.parsed.balanceCheck.ok
                    ? 'Totals match your opening and closing balance — nothing missed.'
                    : `Totals are ${money(Math.abs(result.parsed.balanceCheck.expected - result.parsed.balanceCheck.got))} off your statement balance. Worth a quick look below.`}
                </Text>
              </View>
            ) : null}

            {counts.duplicates ? (
              <View style={{ marginTop: 10, flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: R.md, backgroundColor: C.sunTint }}>
                <Copy size={18} color="#8A6410" />
                <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 13, lineHeight: 18, color: '#6B5214' }}>
                  {counts.duplicates === txs.length
                    ? 'You already have every transaction on this statement, so there’s nothing new to add.'
                    : `${counts.duplicates} ${counts.duplicates === 1 ? 'is' : 'are'} already in Nemo, so I’ve left ${counts.duplicates === 1 ? 'it' : 'them'} out. Tap a row to include it anyway.`}
                </Text>
              </View>
            ) : null}

            {result.summary.detectedSalary && !hasIncome ? (
              <Toggle
                on={useSalary}
                onPress={() => setUseSalary((x) => !x)}
                title={`Use ${money(result.summary.detectedSalary.amount)} as your monthly salary`}
                sub={`Spotted: ${result.summary.detectedSalary.description}`}
              />
            ) : null}
            {!expensesDone ? <Toggle on={useEstimates} onPress={() => setUseEstimates((x) => !x)} title="Use these totals as my monthly spending plan" sub="Saves you answering the spending questions" /> : null}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 20, marginBottom: 12, flexWrap: 'wrap' }}>
              {(
                [
                  ['all', `All ${txs.length}`],
                  ['review', `Check ${counts.review}`],
                  ['expense', 'Money out'],
                  ['income', 'Money in'],
                ] as const
              ).map(([k, l]) =>
                k === 'review' && !counts.review ? null : (
                  <PressScale key={k} hapticKind="select" onPress={() => setFilter(k)} style={{ paddingHorizontal: 14, height: 36, borderRadius: R.pill, justifyContent: 'center', backgroundColor: filter === k ? C.ink : C.card, borderWidth: 1.5, borderColor: filter === k ? C.ink : C.line }}>
                    <Text style={{ fontFamily: F.semi, fontSize: 13, color: filter === k ? '#fff' : k === 'review' ? '#8A6410' : C.ink }}>{l}</Text>
                  </PressScale>
                ),
              )}
            </View>

            <View style={{ backgroundColor: C.card, borderRadius: R.xl, borderWidth: 1, borderColor: C.lineSoft, overflow: 'hidden' }}>
              {shown.map((t, i) => (
                <Animated.View key={t.id} layout={LinearTransition.duration(220)} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: C.lineSoft }}>
                  <Pressable onPress={() => setOpen(open === t.id ? null : t.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, opacity: t.include ? 1 : 0.45 }} accessibilityLabel={`${t.description}, ${money(t.amount)}, tap to edit`}>
                    <CatIcon category={t.category} size={38} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 14.5, color: C.ink, textDecorationLine: t.include ? 'none' : 'line-through' }}>
                        {t.description}
                      </Text>
                      <Text style={{ fontFamily: F.body, fontSize: 12.5, color: t.duplicate || t.confidence === 'low' ? '#8A6410' : C.ink2, marginTop: 2 }}>
                        {shortDate(t.date)} · {cat(t.category).label}
                        {t.duplicate ? ' · already in Nemo' : t.confidence === 'low' ? ' · check category' : ''}
                      </Text>
                    </View>
                    <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: t.type === 'income' ? C.mintDeep : C.ink, fontVariant: ['tabular-nums'] }}>{money(t.type === 'income' ? t.amount : -t.amount)}</Text>
                  </Pressable>
                  {open === t.id ? <RowEditor t={t} onChange={(p) => update(t.id, p)} /> : null}
                </Animated.View>
              ))}
              {!shown.length ? (
                <Text style={{ padding: 20, textAlign: 'center', fontFamily: F.body, color: C.ink2 }}>Nothing here — all good.</Text>
              ) : null}
            </View>
          </ScrollView>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 20, paddingBottom: insets.bottom + 14, backgroundColor: 'rgba(251,246,238,0.97)', borderTopWidth: 1, borderTopColor: C.lineSoft }}>
            {counts.included ? <Button title={`Import ${counts.included} transaction${counts.included === 1 ? '' : 's'}`} onPress={confirm} loading={importing} /> : <Button title="Done" onPress={back} />}
          </View>
        </>
      )}

      {phase === 'done' && (
        <Animated.View entering={FadeIn} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 }}>
          <Nemo size={180} mood="celebrate" />
          <Txt v="h1" center style={{ marginTop: 12 }}>
            {imported} transactions in!
          </Txt>
          <Txt v="body" center color={C.ink2} style={{ marginTop: 8 }}>
            Your dashboard and my answers now use your real spending.
          </Txt>
          <View style={{ alignSelf: 'stretch', marginTop: 28, gap: 8 }}>
            <Button title={from === 'app' ? 'See my dashboard' : 'Back to setup'} onPress={() => (from === 'app' ? router.replace('/(tabs)') : router.replace('/onboarding'))} />
          </View>
        </Animated.View>
      )}
    </View>
  );
}

/** A three-month statement must be averaged before it can stand in for one month's plan. */
function monthsCovered(start: string | null, end: string | null) {
  if (!start || !end) return 1;
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
  return Math.max(1, Math.round(days / 30.4));
}

const ERR_TITLE: Record<string, string> = {
  not_pdf: 'That isn’t a PDF',
  password: 'This PDF is locked',
  scanned: 'This looks like a scan',
  no_transactions: 'No transactions found',
  too_large: 'That file is too big',
  corrupt: 'The file seems damaged',
  rate_limited: 'Let’s take a breather',
  unreadable: 'That file didn’t open',
};

function FileCard({ name, size, preview, pages, failed }: { name: string; size?: number; preview: string | null; pages?: number; failed?: boolean }) {
  return (
    <View style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.card, borderRadius: R.lg, padding: 14, borderWidth: 1, borderColor: failed ? C.coralTint : C.lineSoft, ...shadow(1) }}>
      <View style={{ width: 46, height: 58, borderRadius: 8, backgroundColor: failed ? C.coralTint : C.mintWash, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {preview ? <Image source={{ uri: preview }} style={{ width: 46, height: 58 }} /> : <FileText size={22} color={failed ? C.coral : C.mintDeep} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 14.5, color: C.ink }}>
          {name}
        </Text>
        <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.ink2, marginTop: 2 }}>
          PDF{size ? ` · ${(size / 1024).toFixed(0)} KB` : ''}
          {pages ? ` · ${pages} page${pages > 1 ? 's' : ''}` : ''}
        </Text>
      </View>
    </View>
  );
}

function PulseDot() {
  return <Animated.View entering={FadeIn} style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: C.mintDeep }} />;
}

function Tip({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <View style={{ marginTop: 2 }}>{icon}</View>
      <Text style={{ flex: 1, fontFamily: F.body, fontSize: 13.5, lineHeight: 19, color: C.ink2 }}>{text}</Text>
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.card, borderRadius: R.md, padding: 12, borderWidth: 1, borderColor: C.lineSoft, justifyContent: 'center' }}>
      <Text style={{ fontFamily: F.semi, fontSize: 12, color: C.ink2 }}>{label}</Text>
      <Text style={{ fontFamily: F.display, fontSize: 22, color, marginTop: 2, fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

function Toggle({ on, onPress, title, sub }: { on: boolean; onPress: () => void; title: string; sub: string }) {
  return (
    <PressScale onPress={onPress} hapticKind="select" accessibilityRole="switch" accessibilityState={{ checked: on }} style={{ marginTop: 10, flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: R.lg, backgroundColor: C.card, borderWidth: 1.5, borderColor: on ? C.mintDeep : C.line }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.ink }}>{title}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.ink2, marginTop: 2 }}>{sub}</Text>
      </View>
      <View style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: on ? C.mintDeep : C.line, padding: 3, alignItems: on ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }} />
      </View>
    </PressScale>
  );
}

function RowEditor({ t, onChange }: { t: PTx; onChange: (p: Partial<PTx>) => void }) {
  const cats = t.type === 'income' ? INCOME_CATS : EXPENSE_CATS;
  return (
    <Animated.View entering={FadeIn.duration(180)} style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12, backgroundColor: C.paper }}>
      <View style={{ flexDirection: 'row', gap: 8, paddingTop: 12 }}>
        {(['expense', 'income'] as const).map((ty) => (
          <PressScale key={ty} hapticKind="select" onPress={() => onChange({ type: ty, category: ty === 'income' ? 'other_income' : 'other' })} style={{ flex: 1, height: 38, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: t.type === ty ? C.ink : C.card, borderWidth: 1.5, borderColor: t.type === ty ? C.ink : C.line }}>
            <Text style={{ fontFamily: F.semi, fontSize: 13, color: t.type === ty ? '#fff' : C.ink }}>{ty === 'expense' ? 'Money out' : 'Money in'}</Text>
          </PressScale>
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {cats.map((k) => (
          <PressScale key={k} hapticKind="select" onPress={() => onChange({ category: k })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: R.pill, backgroundColor: t.category === k ? CAT[k].tint : C.card, borderWidth: 1.5, borderColor: t.category === k ? CAT[k].color : C.line }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: CAT[k].color }} />
            <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.ink }}>{CAT[k].label}</Text>
          </PressScale>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, backgroundColor: C.card, borderRadius: R.md, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1.5, borderColor: C.line }}>
          <AmountInput size="sm" value={t.amount} onChange={(v) => v && onChange({ amount: v })} />
        </View>
        <PressScale onPress={() => onChange({ include: !t.include })} style={{ paddingHorizontal: 14, height: 44, borderRadius: R.md, justifyContent: 'center', backgroundColor: t.include ? C.coralTint : C.mintTint }}>
          <Text style={{ fontFamily: F.semi, fontSize: 13, color: t.include ? '#9C3127' : C.mintInk }}>{t.include ? 'Exclude' : 'Include'}</Text>
        </PressScale>
      </View>
    </Animated.View>
  );
}

/** A paper statement with a scan beam sweeping over it while Nemo reads. */
function ScanDoc() {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withRepeat(withSequence(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 1300, easing: Easing.inOut(Easing.quad) })), -1);
  }, [y]);
  const beam = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * 132 }] }));
  const widths = [70, 92, 54, 86, 76, 60, 88, 48, 80, 66];
  return (
    <View style={{ width: 118, height: 150, backgroundColor: '#fff', borderRadius: 10, padding: 12, overflow: 'hidden', transform: [{ rotate: '-4deg' }], borderWidth: 1, borderColor: C.lineSoft, ...shadow(2) }}>
      <View style={{ height: 10, width: 54, borderRadius: 3, backgroundColor: C.mintDeep, opacity: 0.8, marginBottom: 10 }} />
      {widths.map((w, i) => (
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
          <View style={{ height: 5, width: `${w * 0.62}%`, borderRadius: 3, backgroundColor: C.paper2 }} />
          <View style={{ height: 5, width: '22%', borderRadius: 3, backgroundColor: i % 3 === 0 ? C.mintTint : C.paper2 }} />
        </View>
      ))}
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 4, height: 14 }, beam]}>
        <View style={{ height: 2, backgroundColor: C.mint }} />
        <View style={{ height: 12, backgroundColor: 'rgba(79,216,196,0.18)' }} />
      </Animated.View>
    </View>
  );
}
