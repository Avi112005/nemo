import { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ChevronRight, Plus, Sparkles } from 'lucide-react-native';
import { Ring } from '@/components/charts';
import { CoinJar } from '@/components/CoinJar';
import { SectionTitle } from '@/components/Brand';
import { Bar, CatIcon, Card, ErrorState, Est, IconButton, PressScale, Skeleton, Txt } from '@/components/ui';
import { useSnapshot, type Snapshot } from '@/lib/queries';
import { money, moneyShort } from '@/lib/format';
import { C, F, R, cat, shadow } from '@/theme';

export default function Plan() {
  const insets = useSafeAreaInsets();
  const snap = useSnapshot();
  const [refreshing, setRefreshing] = useState(false);
  const s = snap.data;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.paper }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 18, paddingBottom: 140 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await snap.refetch(); setRefreshing(false); }} tintColor={C.mintDeep} />}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt v="h1">Plan</Txt>
        <IconButton label="New savings goal" tone="ink" onPress={() => router.push('/goal/new')} style={{ width: 46, height: 46, borderRadius: 23 }}>
          <Plus size={22} color="#fff" />
        </IconButton>
      </View>
      {snap.isLoading ? (
        <View style={{ gap: 14, marginTop: 16 }}>
          <Skeleton h={170} r={28} />
          <Skeleton h={240} r={22} />
        </View>
      ) : !s ? (
        <ErrorState message={(snap.error as Error)?.message ?? ''} onRetry={() => snap.refetch()} />
      ) : (
        <>
          <MonthlyBudget s={s} />
          <CategoryBudgets s={s} />
          <GoalsList s={s} />
          <PaycheckSplit s={s} />
        </>
      )}
    </ScrollView>
  );
}

function MonthlyBudget({ s }: { s: Snapshot }) {
  const total = s.budget.total;
  const p = total ? s.spent.actual / total : 0;
  const over = total != null && s.spent.actual > total;
  return (
    <Animated.View entering={FadeInDown}>
      <PressScale onPress={() => router.push('/budget/total')} scaleTo={0.985} style={{ marginTop: 16, backgroundColor: C.card, borderRadius: R.xl + 2, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 18, borderWidth: 1, borderColor: C.lineSoft, ...shadow(1) }}>
        <Ring size={96} stroke={10} value={p} color={over ? C.coral : p > 0.85 ? C.sun : C.mintDeep}>
          <Text style={{ fontFamily: F.display, fontSize: 22, color: C.ink }}>{total ? `${Math.round(p * 100)}%` : '—'}</Text>
          <Text style={{ fontFamily: F.semi, fontSize: 10.5, color: C.ink3 }}>used</Text>
        </Ring>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.ink2 }}>{s.monthLabel.split(' ')[0]} budget</Text>
            {s.budget.source === 'plan' ? <Est label="from plan" /> : null}
          </View>
          {total ? (
            <>
              <Text style={{ fontFamily: F.display, fontSize: 28, color: over ? C.coral : C.ink, letterSpacing: -0.6, marginTop: 2, fontVariant: ['tabular-nums'] }}>{money(Math.abs(s.budget.left ?? 0))}</Text>
              <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2 }}>
                {over ? 'over' : 'left'} of {money(total)}
                {s.isCurrentMonth && !over && s.daysLeft ? ` · ${s.daysLeft} days to go` : ''}
              </Text>
            </>
          ) : (
            <Text style={{ fontFamily: F.bold, fontSize: 16, color: C.ink, marginTop: 4 }}>Set a monthly budget</Text>
          )}
        </View>
        <ChevronRight size={18} color={C.ink3} />
      </PressScale>
    </Animated.View>
  );
}

function CategoryBudgets({ s }: { s: Snapshot }) {
  const withBudget = s.spent.byCategory.filter((r) => r.budget);
  const suggestions = s.spent.byCategory.filter((r) => !r.budget && r.actual > 0 && !['housing', 'debt'].includes(r.category)).slice(0, 4);
  return (
    <View>
      <SectionTitle title="Category budgets" color={C.mint} />
      {withBudget.length ? (
        <Card>
          <View style={{ gap: 16 }}>
            {withBudget.map((r) => {
              const p = r.actual / (r.budget ?? 1);
              return (
                <PressScale key={r.category} onPress={() => router.push(`/budget/${r.category}`)} scaleTo={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <CatIcon category={r.category} size={40} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.ink }}>{r.label}</Text>
                      <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: p > 1 ? C.coral : C.ink, fontVariant: ['tabular-nums'] }}>
                        {money(r.actual)} <Text style={{ fontFamily: F.body, color: C.ink3 }}>/ {moneyShort(r.budget!)}</Text>
                      </Text>
                    </View>
                    <Bar value={p} color={cat(r.category).color} height={7} over={p > 1} />
                    <Text style={{ fontFamily: F.body, fontSize: 11.5, color: p > 1 ? '#B63A2E' : p > 0.8 ? '#8A6410' : C.ink3 }}>
                      {p > 1 ? `${money(r.actual - r.budget!)} over budget` : `${money(r.budget! - r.actual)} left${p > 0.8 ? ' — getting close' : ''}`}
                    </Text>
                  </View>
                </PressScale>
              );
            })}
          </View>
        </Card>
      ) : (
        <Txt v="bodySm" style={{ marginBottom: 8 }}>
          Give your flexible categories a limit and Nemo will nudge you at 80% and when you go over.
        </Txt>
      )}
      {suggestions.length ? (
        <View style={{ marginTop: 12, gap: 8 }}>
          <Txt v="label">Suggested — you spend here but have no limit</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {suggestions.map((r) => (
              <PressScale key={r.category} onPress={() => router.push(`/budget/${r.category}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6, paddingRight: 12, height: 42, borderRadius: R.pill, backgroundColor: C.card, borderWidth: 1.5, borderColor: C.line }}>
                <CatIcon category={r.category} size={30} />
                <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.ink }}>{r.label}</Text>
                <Plus size={14} color={C.ink2} />
              </PressScale>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function GoalsList({ s }: { s: Snapshot }) {
  return (
    <View>
      <SectionTitle title="Savings jars" action="New goal" onAction={() => router.push('/goal/new')} color={C.blush} />
      {!s.goals.length ? (
        <PressScale onPress={() => router.push('/goal/new')} style={{ backgroundColor: C.card, borderRadius: R.xl, padding: 20, alignItems: 'center', gap: 6, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.ink3 }}>
          <Text style={{ fontSize: 30 }}>🫙</Text>
          <Text style={{ fontFamily: F.bold, fontSize: 15.5, color: C.ink }}>Create your first goal</Text>
          <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2, textAlign: 'center' }}>Emergency fund, a trip, a new phone — small steps add up.</Text>
        </PressScale>
      ) : (
        <View style={{ gap: 10 }}>
          {s.goals.map((g) => {
            const p = g.target ? g.saved / g.target : 0;
            return (
              <PressScale key={g.id} onPress={() => router.push(`/goal/${g.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.card, borderRadius: R.lg, padding: 14, borderWidth: 1, borderColor: C.lineSoft }}>
                <CoinJar level={p} width={50} tone={p >= 1 ? 'good' : 'mint'} label={g.emoji} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>{g.name}</Text>
                  <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2, marginTop: 2, fontVariant: ['tabular-nums'] }}>
                    {money(g.saved)} of {money(g.target)}
                  </Text>
                  {g.monthly_contribution && p < 1 ? (
                    <Text style={{ fontFamily: F.semi, fontSize: 12, color: C.mintInk, marginTop: 4 }}>~{Math.ceil((g.target - g.saved) / g.monthly_contribution)} month{Math.ceil((g.target - g.saved) / g.monthly_contribution) === 1 ? '' : 's'} at {moneyShort(g.monthly_contribution)}/mo</Text>
                  ) : null}
                </View>
                <Text style={{ fontFamily: F.display, fontSize: 20, color: p >= 1 ? '#8A6410' : C.ink }}>{p >= 1 ? '🎉' : `${Math.round(p * 100)}%`}</Text>
              </PressScale>
            );
          })}
        </View>
      )}
    </View>
  );
}

function PaycheckSplit({ s }: { s: Snapshot }) {
  const income = s.income.stated || s.income.actual;
  if (!income) return null;
  const pe = s.plan.plannedExpenses;
  // Prefer the monthly plan; fall back to what was actually spent where there's no plan.
  const get = (k: string) => (pe[k] != null ? pe[k] : s.spent.byCategory.find((r) => r.category === k)?.actual || 0);
  const needs = ['housing', 'groceries', 'transport', 'bills', 'health', 'education'].reduce((a, k) => a + get(k), 0) + (s.commitments.debtRepayment || s.spent.byCategory.find((r) => r.category === 'debt')?.actual || 0);
  const wants = ['dining', 'shopping', 'entertainment', 'subscriptions', 'other'].reduce((a, k) => a + get(k), 0);
  const save = Math.max(0, income - needs - wants);
  const rows = [
    { label: 'Essentials', v: needs, target: 0.5, color: '#3B7DD8' },
    { label: 'Lifestyle', v: wants, target: 0.3, color: '#F08A3C' },
    { label: 'Left to save', v: save, target: 0.2, color: C.mintDeep },
  ];
  return (
    <View>
      <SectionTitle title="Your paycheck, split" />
      <Card>
        <View style={{ flexDirection: 'row', height: 16, borderRadius: 8, overflow: 'hidden', gap: 2 }}>
          {rows.map((r) => (
            <View key={r.label} style={{ flex: Math.max(r.v, 1), backgroundColor: r.color }} />
          ))}
        </View>
        <View style={{ marginTop: 14, gap: 10 }}>
          {rows.map((r) => (
            <View key={r.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: r.color }} />
              <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14, color: C.ink }}>{r.label}</Text>
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.ink, fontVariant: ['tabular-nums'] }}>{money(r.v)}</Text>
              <Text style={{ width: 92, textAlign: 'right', fontFamily: F.body, fontSize: 12, color: C.ink3 }}>
                {Math.round((r.v / income) * 100)}% · aim {Math.round(r.target * 100)}%
              </Text>
            </View>
          ))}
        </View>
        <PressScale onPress={() => router.push({ pathname: '/chat/new', params: { q: 'How much should I save from my paycheck?' } })} style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.mintWash, borderRadius: R.md, padding: 12 }}>
          <Sparkles size={16} color={C.mintInk} />
          <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 13.5, color: C.mintInk }}>Ask Nemo for a saving plan that fits you</Text>
          <ChevronRight size={16} color={C.mintInk} />
        </PressScale>
        <Txt v="bodySm" color={C.ink3} style={{ marginTop: 10 }}>
          Uses your monthly spending plan, and recorded spending where you haven’t planned a category. The 50/30/20 aims are a guide, not a rule.
        </Txt>
      </Card>
    </View>
  );
}
