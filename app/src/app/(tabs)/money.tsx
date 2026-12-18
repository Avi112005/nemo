import { useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, FileText, Plus, Search, Trash2, Upload, X } from 'lucide-react-native';
import { Nemo } from '@/components/nemo/Nemo';
import { Button, CatIcon, Card, ErrorState, IconButton, PressScale, Skeleton, Txt, toast } from '@/components/ui';
import { TxRow } from '@/components/TxRow';
import { Receipt } from '@/components/Receipt';
import { Amount, SectionTitle } from '@/components/Brand';
import { api } from '@/lib/api';
import { invalidateMoney, useIncomes, useSnapshot, useStatements, useTransactions } from '@/lib/queries';
import { dayLabel, money, monthLabel, shiftMonth, shortDate } from '@/lib/format';
import { confirm } from '@/lib/confirm';
import { toMonthly } from '@/lib/onboarding';
import { C, CAT, EXPENSE_CATS, F, R, cat } from '@/theme';

export default function Money() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ category?: string; tab?: string }>();
  const [tab, setTab] = useState<'activity' | 'income'>(params.tab === 'income' ? 'income' : 'activity');
  useEffect(() => {
    if (params.tab === 'income') setTab('income');
    if (params.category) setTab('activity');
  }, [params.tab, params.category]);
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 18, paddingBottom: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Txt v="h1">Money</Txt>
          <IconButton label={tab === 'income' ? 'Add income' : 'Add a transaction'} tone="ink" onPress={() => router.push(tab === 'income' ? '/income/new' : '/tx/new')} style={{ width: 46, height: 46, borderRadius: 23 }}>
            <Plus size={22} color="#fff" />
          </IconButton>
        </View>
        <View style={{ flexDirection: 'row', backgroundColor: C.paper2, borderRadius: R.pill, padding: 4, marginTop: 14 }}>
          {(['activity', 'income'] as const).map((t) => (
            <PressScale key={t} hapticKind="select" onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} style={{ flex: 1, height: 40, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === t ? C.card : 'transparent' }}>
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: tab === t ? C.ink : C.ink2 }}>{t === 'activity' ? 'Activity' : 'Income & statements'}</Text>
            </PressScale>
          ))}
        </View>
      </View>
      {tab === 'activity' ? <Activity initialCategory={params.category} /> : <IncomeTab />}
    </View>
  );
}

// ------------------------------------------------------------------------- activity

function Activity({ initialCategory }: { initialCategory?: string }) {
  const snap = useSnapshot();
  const [month, setMonth] = useState<string | undefined>();
  const m = month ?? snap.data?.month;
  const [category, setCategory] = useState<string | undefined>(initialCategory);
  const [type, setType] = useState<'expense' | 'income' | undefined>();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => setCategory(initialCategory), [initialCategory]);
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const txs = useTransactions({ month: m, category, type, q: query || undefined });
  const [refreshing, setRefreshing] = useState(false);

  const groups = useMemo(() => {
    const g: { day: string; items: any[]; net: number }[] = [];
    for (const t of txs.data ?? []) {
      let last = g[g.length - 1];
      if (!last || last.day !== t.date) g.push((last = { day: t.date, items: [], net: 0 }));
      last.items.push(t);
      last.net += t.type === 'income' ? t.amount : -t.amount;
    }
    return g;
  }, [txs.data]);
  const totals = useMemo(() => {
    const list = txs.data ?? [];
    return { out: list.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0), in: list.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0) };
  }, [txs.data]);
  const viewSnap = useSnapshot(m);
  const usedCats = useMemo(() => new Set((viewSnap.data?.spent.byCategory ?? []).filter((r) => r.actual > 0).map((r) => r.category)), [viewSnap.data]);
  const cats = EXPENSE_CATS.filter((c) => usedCats.has(c) || c === category);
  const earliest = snap.data?.months[snap.data.months.length - 1];

  return (
    <ScrollView
      contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 140 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await txs.refetch(); setRefreshing(false); }} tintColor={C.mintDeep} />}
      keyboardShouldPersistTaps="handled"
    >
      {/* Month + totals */}
      {m ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: -8 }}>
            <IconButton label="Previous month" tone="clear" style={{ opacity: earliest && m > earliest ? 1 : 0.25 }} onPress={() => earliest && m > earliest && setMonth(shiftMonth(m, -1))}>
              <ChevronLeft size={18} color={C.ink} />
            </IconButton>
            <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>{monthLabel(m)}</Text>
            <IconButton label="Next month" tone="clear" style={{ opacity: snap.data && m < snap.data.month ? 1 : 0.25 }} onPress={() => snap.data && m < snap.data.month && setMonth(shiftMonth(m, 1))}>
              <ChevronRight size={18} color={C.ink} />
            </IconButton>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.ink, fontVariant: ['tabular-nums'] }}>−{money(totals.out)}</Text>
            {totals.in ? <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.mintDeep, fontVariant: ['tabular-nums'] }}>+{money(totals.in)}</Text> : null}
          </View>
        </View>
      ) : null}

      {/* Search */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: R.pill, paddingHorizontal: 16, height: 46, borderWidth: 1.5, borderColor: C.line, marginTop: 10 }}>
        <Search size={17} color={C.ink3} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search transactions" placeholderTextColor={C.ink3} style={{ flex: 1, fontFamily: F.body, fontSize: 15, color: C.ink, outlineStyle: 'none' } as any} accessibilityLabel="Search transactions" />
        {q ? (
          <IconButton label="Clear search" tone="clear" style={{ width: 28, height: 28 }} onPress={() => setQ('')}>
            <X size={16} color={C.ink2} />
          </IconButton>
        ) : null}
      </View>

      {/* Filters */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, marginTop: 12 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }}>
        <Filter label="All" active={!category && !type} onPress={() => { setCategory(undefined); setType(undefined); }} />
        <Filter label="Money in" active={type === 'income'} onPress={() => { setType(type === 'income' ? undefined : 'income'); setCategory(undefined); }} />
        {cats.map((c) => (
          <Filter key={c} label={CAT[c].label} color={CAT[c].color} active={category === c} onPress={() => { setCategory(category === c ? undefined : c); setType(undefined); }} />
        ))}
      </ScrollView>

      {category && snap.data ? <CategoryHeader category={category} /> : null}

      {txs.isLoading ? (
        <View style={{ gap: 10, marginTop: 16 }}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} h={58} r={16} />
          ))}
        </View>
      ) : txs.isError ? (
        <ErrorState message={(txs.error as Error).message} onRetry={() => txs.refetch()} />
      ) : !groups.length ? (
        <Animated.View entering={FadeIn} style={{ alignItems: 'center', paddingTop: 34, gap: 8 }}>
          <Nemo size={110} mood={query ? 'thinking' : 'neutral'} />
          <Txt v="h3" center>
            {query ? `Nothing matches “${query}”` : 'Nothing here yet'}
          </Txt>
          <Txt v="bodySm" center>
            {query ? 'Try a different word or clear the filters.' : 'Add an expense, or upload a statement to fill this in.'}
          </Txt>
          {!query ? (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Button title="Add expense" small onPress={() => router.push('/tx/new')} />
              <Button title="Upload statement" variant="secondary" small onPress={() => router.push({ pathname: '/onboarding/statement', params: { from: 'app' } })} />
            </View>
          ) : null}
        </Animated.View>
      ) : (
        groups.map((g, gi) => (
          <Animated.View key={g.day} entering={FadeInDown.delay(Math.min(gi, 6) * 30)}>
            <Receipt title={dayLabel(g.day)} right={money(g.net, { sign: true })} style={{ marginTop: 16 }}>
              {g.items.map((t, i) => (
                <TxRow key={t.id} t={t} first={i === 0} receipt hideDate />
              ))}
            </Receipt>
          </Animated.View>
        ))
      )}
    </ScrollView>
  );
}

function CategoryHeader({ category }: { category: string }) {
  const snap = useSnapshot();
  const row = snap.data?.spent.byCategory.find((r) => r.category === category);
  return (
    <Animated.View entering={FadeIn} style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cat(category).tint, borderRadius: R.lg, padding: 14 }}>
      <CatIcon category={category} size={42} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>{cat(category).label}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2, marginTop: 2 }}>
          {row ? `${money(row.actual)} this month${row.budget ? ` · budget ${money(row.budget)}` : ''}` : 'No spending this month'}
        </Text>
      </View>
      <PressScale onPress={() => router.push(`/budget/${category}`)} style={{ paddingHorizontal: 12, height: 34, borderRadius: R.pill, backgroundColor: C.card, justifyContent: 'center' }}>
        <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.ink }}>{row?.budget ? 'Edit budget' : 'Set budget'}</Text>
      </PressScale>
    </Animated.View>
  );
}

function Filter({ label, active, onPress, color }: { label: string; active: boolean; onPress: () => void; color?: string }) {
  return (
    <PressScale hapticKind="select" onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: R.pill, backgroundColor: active ? C.ink : C.card, borderWidth: 1.5, borderColor: active ? C.ink : C.line }}>
      {color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /> : null}
      <Text style={{ fontFamily: F.semi, fontSize: 13, color: active ? '#fff' : C.ink }}>{label}</Text>
    </PressScale>
  );
}

// ------------------------------------------------------------------------- income

function IncomeTab() {
  const qc = useQueryClient();
  const incomes = useIncomes();
  const statements = useStatements();
  const snap = useSnapshot();
  const total = (incomes.data ?? []).reduce((s, i) => s + (i.frequency === 'irregular' ? 0 : toMonthly(i.amount, i.frequency)), 0);

  const removeStatement = async (s: any) => {
    if (!(await confirm('Remove this statement?', `${s.filename} and the ${s.summary?.count ?? ''} transactions imported from it will be deleted.`, 'Remove'))) return;
    try {
      await api(`/statements/${s.id}`, { method: 'DELETE' });
      await invalidateMoney(qc);
      await qc.invalidateQueries({ queryKey: ['statements'] });
      toast({ title: 'Statement removed', tone: 'info' });
    } catch (e: any) {
      toast({ title: 'Couldn’t remove', body: e.message, tone: 'warn' });
    }
  };

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 140 }}>
      {/* Payslip stub: money in, styled like the receipts used for money out */}
      <Receipt title="Payslip · monthly" right={snap.data?.monthLabel.toUpperCase()} style={{ marginTop: 16 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <View>
            <Text style={{ fontFamily: F.displayItalic, fontSize: 14, color: C.ink2 }}>regular income</Text>
            <Amount value={total} size={36} animate={false} />
          </View>
          <View style={{ alignItems: 'flex-end', paddingBottom: 6 }}>
            <Text style={{ fontFamily: F.semi, fontSize: 11.5, color: C.ink3 }}>received</Text>
            <Text style={{ fontFamily: F.bold, fontSize: 15, color: snap.data?.income.actual ? C.mintDeep : C.ink3, fontVariant: ['tabular-nums'] }}>{snap.data?.income.actual ? money(snap.data.income.actual) : 'not yet'}</Text>
          </View>
        </View>
      </Receipt>

      <SectionTitle title="Income sources" action="Add" onAction={() => router.push('/income/new')} color={C.mint} />
      {incomes.isLoading ? (
        <Skeleton h={70} r={20} />
      ) : !incomes.data?.length ? (
        <PressScale onPress={() => router.push('/income/new')} style={{ backgroundColor: C.card, borderRadius: R.lg, padding: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.ink3, alignItems: 'center', gap: 6 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>Add your income</Text>
          <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2, textAlign: 'center' }}>So Nemo can tell you what’s left each month.</Text>
        </PressScale>
      ) : (
        <Card padded={false}>
          {incomes.data.map((i, idx) => (
            <PressScale key={i.id} onPress={() => router.push(`/income/${i.id}`)} scaleTo={0.99} hapticKind={false} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: idx ? 1 : 0, borderTopColor: C.lineSoft }}>
              <CatIcon category={i.source} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.ink }}>
                  {i.label} {i.is_primary ? <Text style={{ fontFamily: F.bold, fontSize: 11, color: C.mintDeep }}>  MAIN</Text> : null}
                </Text>
                <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.ink2, marginTop: 2 }}>
                  {cat(i.source).label} · {i.frequency === 'biweekly' ? 'every 2 weeks' : i.frequency}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.mintDeep, fontVariant: ['tabular-nums'] }}>{money(i.amount)}</Text>
                {i.frequency !== 'monthly' && i.frequency !== 'irregular' ? <Text style={{ fontFamily: F.body, fontSize: 11.5, color: C.ink3 }}>≈ {money(toMonthly(i.amount, i.frequency))}/mo</Text> : null}
              </View>
            </PressScale>
          ))}
        </Card>
      )}

      <SectionTitle title="Bank statements" />
      <PressScale onPress={() => router.push({ pathname: '/onboarding/statement', params: { from: 'app' } })} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.mintWash, borderRadius: R.lg, padding: 16, borderWidth: 1.5, borderColor: C.mintTint }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' }}>
          <Upload size={20} color={C.mintInk} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>Upload a statement</Text>
          <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2, marginTop: 2 }}>PDF from your bank — Nemo extracts and sorts it.</Text>
        </View>
      </PressScale>
      <View style={{ gap: 10, marginTop: 10 }}>
        {(statements.data ?? [])
          .filter((s) => s.status === 'imported')
          .map((s) => (
            <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: R.lg, padding: 14, borderWidth: 1, borderColor: C.lineSoft }}>
              <FileText size={20} color={C.ink2} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 14, color: C.ink }}>
                  {s.bank ?? s.filename}
                </Text>
                <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.ink2, marginTop: 2 }}>
                  {s.period_start ? `${shortDate(s.period_start)} – ${shortDate(s.period_end)} · ` : ''}
                  {s.summary?.count ?? 0} transactions
                </Text>
              </View>
              <IconButton label="Remove statement" tone="clear" onPress={() => removeStatement(s)}>
                <Trash2 size={17} color={C.ink3} />
              </IconButton>
            </View>
          ))}
      </View>
    </ScrollView>
  );
}
