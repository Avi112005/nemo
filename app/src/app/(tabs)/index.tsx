import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Extrapolation, FadeInDown, FadeInRight, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowRight, ChevronLeft, ChevronRight, Plus } from 'lucide-react-native';
import { Nemo, type NemoMood } from '@/components/nemo/Nemo';
import { CoinJar } from '@/components/CoinJar';
import { Amount, SectionTitle, Tape } from '@/components/Brand';
import { LinearGradient } from 'expo-linear-gradient';
import { TxRow } from '@/components/TxRow';
import { Receipt } from '@/components/Receipt';
import { PaceChart, StackedBar } from '@/components/charts';
import { Bar, CatIcon, Card, ErrorState, Est, IconButton, PressScale, Skeleton, Txt } from '@/components/ui';
import { useNemoHome, usePauses, useSnapshot, useTransactions, type Insight, type Snapshot } from '@/lib/queries';
import { untilLabel } from '@/lib/pauses';
import { money, moneyShort, monthLabel, shiftMonth } from '@/lib/format';
import { C, F, R, cat, shadow } from '@/theme';

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width: ww } = useWindowDimensions();
  const width = Math.min(ww, 480);
  const [month, setMonth] = useState<string | undefined>(undefined);
  const snap = useSnapshot(month);
  const home = useNemoHome();
  const recent = useTransactions({ month: snap.data?.month, limit: '5' });
  const [refreshing, setRefreshing] = useState(false);
  const qc = useQueryClient();
  const s = snap.data;
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([snap.refetch(), home.refetch(), recent.refetch(), qc.invalidateQueries({ queryKey: ['pauses'] })]);
    setRefreshing(false);
  };

  const months = s?.months ?? [];
  const cur = s?.month;
  const canPrev = !!cur && months.some((m) => m < cur);
  const canNext = !!cur && !s?.isCurrentMonth;

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
    <Animated.ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 140, paddingHorizontal: 18 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.mintDeep} />}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          {home.data ? (
            <Animated.Text entering={FadeInDown} style={{ fontFamily: F.display, fontSize: 26, letterSpacing: -0.6, color: C.ink }} numberOfLines={1}>
              {home.data.greeting}
            </Animated.Text>
          ) : (
            <Skeleton h={28} w="70%" />
          )}
          {cur ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 4, marginLeft: -6 }}>
              <IconButton label="Previous month" tone="clear" style={{ width: 28, height: 28, opacity: canPrev ? 1 : 0.25 }} onPress={() => canPrev && setMonth(shiftMonth(cur, -1))}>
                <ChevronLeft size={16} color={C.ink2} />
              </IconButton>
              <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.ink2 }}>{monthLabel(cur)}</Text>
              <IconButton label="Next month" tone="clear" style={{ width: 28, height: 28, opacity: canNext ? 1 : 0.25 }} onPress={() => canNext && setMonth(shiftMonth(cur, 1))}>
                <ChevronRight size={16} color={C.ink2} />
              </IconButton>
            </View>
          ) : null}
        </View>
        <IconButton label="Add a transaction" tone="ink" onPress={() => router.push('/tx/new')} style={{ width: 46, height: 46, borderRadius: 23 }}>
          <Plus size={22} color="#fff" />
        </IconButton>
      </View>

      {snap.isLoading ? (
        <View style={{ gap: 14, marginTop: 18 }}>
          <Skeleton h={280} r={28} />
          <Skeleton h={84} r={22} />
          <Skeleton h={160} r={22} />
        </View>
      ) : snap.isError || !s ? (
        <ErrorState message={(snap.error as Error)?.message ?? 'Unknown error'} onRetry={() => snap.refetch()} />
      ) : (
        <>
          <Hero s={s} width={width - 36} />
          <NemoNudge mood={(home.data?.mood as NemoMood) ?? 'happy'} line={home.data?.line} />
          <Paused />
          {s.insights.length ? <Insights items={s.insights} /> : null}
          <Breakdown s={s} />
          <Goals s={s} />
          <Recent items={recent.data ?? []} loading={recent.isLoading} />
          <Txt v="bodySm" center color={C.ink3} style={{ marginTop: 26, paddingHorizontal: 20 }}>
            Solid numbers come from your recorded transactions. Figures marked “est.” or drawn dashed are estimates from your answers or projections.
          </Txt>
        </>
      )}
    </Animated.ScrollView>
    {s ? <DockedPill s={s} scrollY={scrollY} top={insets.top} /> : null}
    </View>
  );
}

/** Once the hero scrolls away, the number that matters docks at the top with a mini jar. */
function DockedPill({ s, scrollY, top }: { s: Snapshot; scrollY: SharedValue<number>; top: number }) {
  const a = useAnimatedStyle(() => {
    const t = interpolate(scrollY.value, [300, 380], [0, 1], Extrapolation.CLAMP);
    return { opacity: t, transform: [{ translateY: (1 - t) * -24 }, { scale: 0.94 + t * 0.06 }] };
  });
  const base = s.budget.total ?? (s.income.stated || s.income.actual);
  const avail = s.budget.left ?? s.leftThisMonth ?? 0;
  return (
    <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', top: top + 6, left: 0, right: 0, alignItems: 'center' }, a]}>
      <BlurView intensity={40} tint="light" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 16, paddingVertical: 6, borderRadius: R.pill, overflow: 'hidden', backgroundColor: 'rgba(255,253,248,0.88)', borderWidth: 1, borderColor: C.lineSoft, ...shadow(2) }}>
        <CoinJar level={base ? Math.max(0, avail) / base : 0} width={26} />
        <Text style={{ fontFamily: F.display, fontSize: 17, color: (s.leftThisMonth ?? 0) < 0 ? C.coral : C.ink, fontVariant: ['tabular-nums'] }}>{money(s.leftThisMonth ?? 0)}</Text>
        <Text style={{ fontFamily: F.displayItalic, fontSize: 13, color: C.ink2 }}>left</Text>
      </BlurView>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------- hero

function Hero({ s, width }: { s: Snapshot; width: number }) {
  const left = s.leftThisMonth;
  const isEst = s.income.basis === 'estimate';
  const over = left != null && left < 0;
  const income = s.income.basis === 'actual' ? s.income.actual : s.income.stated;
  // Jar level: share of the budget (or income) still available this month.
  const base = s.budget.total ?? income;
  const avail = s.budget.left ?? left ?? 0;
  const level = base ? Math.max(0, avail) / base : 0;
  // Where the level should be today to finish exactly on budget.
  const pace = s.isCurrentMonth ? 1 - s.dayOfMonth / s.daysInMonth : null;
  const tone: 'good' | 'warn' | 'empty' = avail <= 0 ? 'empty' : level < 0.15 || (pace != null && level < pace - 0.08) ? 'warn' : 'good';
  const status =
    avail <= 0
      ? 'Budget used up'
      : pace == null
        ? `${Math.round(level * 100)}% of budget unspent`
        : level >= pace
          ? 'Above today’s line — on track'
          : 'Below today’s line — slow down';
  return (
    <Animated.View entering={FadeInDown.delay(60).springify().damping(18)} style={{ marginTop: 18, borderRadius: 32, overflow: 'hidden', borderWidth: 1, borderColor: '#F3E6C8', ...shadow(2) }}>
      <LinearGradient colors={['#FFF3D1', '#FFF9EC', '#FBF6EE']} start={{ x: 0.9, y: 0 }} end={{ x: 0.1, y: 1 }} style={{ paddingTop: 20 }}>
        <View style={{ flexDirection: 'row', paddingLeft: 22, paddingRight: 14 }}>
          <View style={{ flex: 1, paddingTop: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontFamily: F.displayItalic, fontSize: 16, color: C.ink2 }}>{s.isCurrentMonth ? 'left this month' : `left in ${s.monthLabel.split(' ')[0]}`}</Text>
              {isEst ? <Est /> : null}
            </View>
            {left == null ? (
              <Text style={{ fontFamily: F.display, fontSize: 22, color: C.ink, marginTop: 8 }}>Add your income to see this</Text>
            ) : (
              <Amount value={left} size={44} color={over ? C.coral : C.ink} style={{ marginTop: 2 }} />
            )}
            <Text style={{ fontFamily: F.semi, fontSize: 13.5, lineHeight: 19, color: C.ink2, marginTop: 4 }}>
              {over ? 'More went out than came in.' : s.isCurrentMonth && s.budget.dailyAllowance != null ? `≈ ${money(s.budget.dailyAllowance)} a day · ${s.daysLeft} days to go` : `${money(s.spent.actual)} spent of ${money(income)}`}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, alignSelf: 'flex-start', backgroundColor: tone === 'good' ? C.mintTint : tone === 'warn' ? '#FFE7CC' : C.coralTint, paddingHorizontal: 10, paddingVertical: 5, borderRadius: R.pill }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tone === 'good' ? C.mintDeep : tone === 'warn' ? '#E07B1F' : C.coral }} />
              <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: tone === 'good' ? C.mintInk : tone === 'warn' ? '#8A4A0C' : '#9C3127' }}>{status}</Text>
            </View>
          </View>
          <CoinJar level={level} pace={pace} width={112} tone={tone} label={`${Math.round(level * 100)}%`} />
        </View>

        <View style={{ marginTop: 10 }}>
          <PaceChart cumulative={s.spent.cumulative} daysInMonth={s.daysInMonth} budget={s.budget.total} projected={s.spent.projected} width={width} height={78} dark={false} />
        </View>
        <View style={{ flexDirection: 'row', gap: 14, paddingHorizontal: 22, marginTop: 4, flexWrap: 'wrap' }}>
          <Legend label="Spent" />
          {s.budget.total ? <Legend dot label="Budget pace" /> : null}
          {s.spent.projected ? <Legend dash label={`~${moneyShort(s.spent.projected)} by month end`} /> : null}
        </View>

        <View style={{ flexDirection: 'row', marginTop: 14, marginHorizontal: 12, marginBottom: 12, backgroundColor: 'rgba(255,255,255,0.75)', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(235,226,211,0.9)' }}>
          <Mini label="In" value={money(income)} est={isEst} />
          <Mini label="Out" value={money(s.spent.actual)} sub={s.spent.previousMonth ? `${s.spent.actual > s.spent.previousMonth ? '↑' : '↓'} vs ${moneyShort(s.spent.previousMonth)} last mo` : undefined} border />
          <Mini label="Budget left" value={s.budget.left != null ? money(s.budget.left) : '—'} warn={(s.budget.left ?? 0) < 0} est={s.budget.source === 'plan'} border onPress={() => router.push('/plan')} />
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

function Legend({ label, dash, dot }: { label: string; dash?: boolean; dot?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 2 }}>
        {dot ? [0, 1, 2].map((i) => <View key={i} style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: C.ink3 }} />) : dash ? [0, 1].map((i) => <View key={i} style={{ width: 6, height: 2, backgroundColor: C.mintDeep, opacity: 0.8 }} />) : <View style={{ width: 14, height: 3, borderRadius: 2, backgroundColor: C.mintDeep }} />}
      </View>
      <Text style={{ fontFamily: F.semi, fontSize: 11, color: C.ink2 }}>{label}</Text>
    </View>
  );
}

function Mini({ label, value, sub, est, warn, border, onPress }: { label: string; value: string; sub?: string; est?: boolean; warn?: boolean; border?: boolean; onPress?: () => void }) {
  return (
    <PressScale onPress={onPress} disabled={!onPress} hapticKind={onPress ? 'light' : false} style={{ flex: 1, paddingVertical: 12, paddingHorizontal: 12, borderLeftWidth: border ? 1 : 0, borderLeftColor: C.lineSoft }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Text style={{ fontFamily: F.semi, fontSize: 11.5, color: C.ink3 }}>{label}</Text>
        {est ? <Text style={{ fontFamily: F.bold, fontSize: 9.5, color: C.ink3 }}>est.</Text> : null}
      </View>
      <Text style={{ fontFamily: F.bold, fontSize: 15, color: warn ? C.coral : C.ink, marginTop: 3, fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {sub ? (
        <Text style={{ fontFamily: F.body, fontSize: 10.5, color: C.ink3, marginTop: 2 }} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </PressScale>
  );
}

// ---------------------------------------------------------------------------- nemo

function NemoNudge({ mood, line }: { mood: NemoMood; line?: string }) {
  if (!line) return null;
  return (
    <Animated.View entering={FadeInDown.delay(120)}>
      <PressScale onPress={() => router.push('/chat/new')} style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.card, borderRadius: 24, paddingVertical: 8, paddingLeft: 4, paddingRight: 14, borderWidth: 1, borderColor: C.lineSoft, ...shadow(1) }}>
        <Nemo size={72} mood={mood} shadow={false} interactive={false} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 14.5, lineHeight: 20, color: C.ink }}>{line}</Text>
          <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: C.mintInk, marginTop: 4 }}>Talk it through →</Text>
        </View>
      </PressScale>
    </Animated.View>
  );
}

/** Purchases the user chose to sleep on — a night-sky ticket with a countdown. */
function Paused() {
  const pauses = usePauses();
  const [, tick] = useState(0);
  const waiting = (pauses.data ?? []).filter((p) => p.status === 'waiting');
  // Re-render each 20s so "in 30 sec" flips to "decide now" without a refresh.
  useEffect(() => {
    if (!waiting.length) return;
    const t = setInterval(() => tick((n) => n + 1), 20_000);
    return () => clearInterval(t);
  }, [waiting.length]);
  if (!waiting.length) return null;
  return (
    <View style={{ marginTop: 12, gap: 8 }}>
      {waiting.slice(0, 2).map((p, i) => {
        const when = untilLabel(p.remind_at);
        const ready = when === 'now';
        const g = p.impact.goal;
        return (
          <Animated.View key={p.id} entering={FadeInDown.delay(140 + i * 60)}>
            <PressScale onPress={() => router.push(`/pause/${p.id}`)} accessibilityLabel={`Sleeping on ${p.item}, ${money(p.amount)}. ${ready ? 'Ready to decide' : `Reminder ${when}`}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.night, borderRadius: 22, paddingVertical: 8, paddingLeft: 4, paddingRight: 14, overflow: 'hidden', ...shadow(1) }}>
              {/* a few stars */}
              {[
                [18, 8],
                [64, 30],
                [210, 10],
                [150, 42],
              ].map(([x, y], k) => (
                <View key={k} style={{ position: 'absolute', left: `${(x / 300) * 100}%`, top: y, width: 3, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)' }} />
              ))}
              <Nemo size={54} mood={ready ? 'thinking' : 'sleepy'} shadow={false} interactive={false} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.displayItalic, fontSize: 12.5, color: 'rgba(255,255,255,0.65)' }}>sleeping on it</Text>
                <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 15, color: '#fff', marginTop: 1 }}>
                  {cap(p.item)} · {money(p.amount)}
                </Text>
                {g ? (
                  <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 11.5, color: C.mint, marginTop: 2 }}>
                    {p.impact.daysCloser ? `skip it → ${g.emoji} ${p.impact.daysCloser} day${p.impact.daysCloser === 1 ? '' : 's'} closer` : `skip it → ${g.emoji} ${g.name}`}
                  </Text>
                ) : null}
              </View>
              <View style={{ alignItems: 'center', backgroundColor: ready ? C.sun : 'rgba(255,255,255,0.1)', borderRadius: R.pill, paddingHorizontal: 11, paddingVertical: 6 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 12, color: ready ? C.ink : '#fff' }}>{ready ? 'Decide' : when}</Text>
              </View>
            </PressScale>
          </Animated.View>
        );
      })}
    </View>
  );
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const NOTE = {
  warn: { bg: '#FFE9E4', tape: 'rgba(242,103,90,0.35)', fg: '#8E2C22' },
  good: { bg: '#E3F7F1', tape: 'rgba(79,216,196,0.5)', fg: C.mintInk },
  info: { bg: '#FFF3CF', tape: 'rgba(255,197,61,0.6)', fg: '#6B5214' },
};

/** Nemo's observations as taped sticky notes — tilted a touch, signed by Nemo. */
function Insights({ items }: { items: Insight[] }) {
  return (
    <View>
      <SectionTitle title="Nemo noticed" action={`${items.length} notes`} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 18, paddingTop: 12, paddingBottom: 10 }} style={{ marginHorizontal: -18, paddingLeft: 18 }} snapToInterval={246} decelerationRate="fast">
        {items.map((it, i) => {
          const tone = NOTE[it.tone];
          const rot = [-1.8, 1.4, -0.8, 1.9][i % 4];
          return (
            <Animated.View key={it.id} entering={FadeInRight.delay(i * 70).springify().damping(16)} style={{ transform: [{ rotate: `${rot}deg` }] }}>
              <PressScale
                onPress={() => (it.ask ? router.push({ pathname: '/chat/new', params: { q: it.ask } }) : it.cta ? router.push(it.cta.route as any) : undefined)}
                style={{ width: 232, minHeight: 168, backgroundColor: tone.bg, borderRadius: 6, borderBottomRightRadius: 22, padding: 16, paddingTop: 20, justifyContent: 'space-between', ...shadow(1) }}
              >
                <Tape color={tone.tape} rotate={-rot * 2} />
                <View>
                  <Text style={{ fontFamily: F.display, fontSize: 17, lineHeight: 22, color: C.ink, letterSpacing: -0.2 }}>{it.title}</Text>
                  <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.ink2, marginTop: 6 }}>{it.body}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Nemo size={26} mood={it.tone === 'warn' ? 'concerned' : it.tone === 'good' ? 'proud' : 'happy'} still shadow={false} interactive={false} />
                    <Text style={{ fontFamily: F.displayItalic, fontSize: 12.5, color: tone.fg }}>— Nemo</Text>
                  </View>
                  <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: tone.fg }}>{it.ask ? 'Ask me →' : `${it.cta?.label} →`}</Text>
                </View>
              </PressScale>
            </Animated.View>
          );
        })}
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------- breakdown

function Breakdown({ s }: { s: Snapshot }) {
  const rows = s.spent.byCategory.filter((r) => r.actual > 0);
  if (!rows.length)
    return (
      <View>
        <SectionTitle title="Where it went" />
        <Card>
          <View style={{ alignItems: 'center', gap: 6, paddingVertical: 8 }}>
            <Nemo size={84} mood="thinking" shadow={false} />
            <Txt v="h3" center>
              No spending in {s.monthLabel.split(' ')[0]} yet
            </Txt>
            <Txt v="bodySm" center>
              Add an expense or upload a statement, and I’ll break it down here.
            </Txt>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <PressScale onPress={() => router.push('/tx/new')} style={pill}>
                <Text style={pillText}>Add expense</Text>
              </PressScale>
              <PressScale onPress={() => router.push({ pathname: '/onboarding/statement', params: { from: 'app' } })} style={pill}>
                <Text style={pillText}>Upload statement</Text>
              </PressScale>
            </View>
          </View>
        </Card>
      </View>
    );
  return (
    <View>
      <SectionTitle title="Where it went" action="See all" onAction={() => router.push('/money')} color={C.mint} />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
          <Text style={{ fontFamily: F.display, fontSize: 26, color: C.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] }}>{money(s.spent.actual)}</Text>
          <Text style={{ fontFamily: F.semi, fontSize: 12.5, color: C.ink2 }}>{s.txCount} transactions</Text>
        </View>
        <StackedBar rows={rows} total={s.spent.actual} />
        <View style={{ marginTop: 16, gap: 14 }}>
          {rows.slice(0, 5).map((r) => (
            <PressScale key={r.category} onPress={() => router.push({ pathname: '/money', params: { category: r.category } })} scaleTo={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <CatIcon category={r.category} size={38} />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.ink }}>{r.label}</Text>
                  <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: r.budget && r.actual > r.budget ? C.coral : C.ink, fontVariant: ['tabular-nums'] }}>{money(r.actual)}</Text>
                </View>
                {r.budget ? (
                  <View style={{ gap: 4 }}>
                    <Bar value={r.actual / r.budget} color={cat(r.category).color} height={6} over={r.actual > r.budget} />
                    <Text style={{ fontFamily: F.body, fontSize: 11.5, color: r.actual > r.budget ? '#B63A2E' : C.ink3 }}>
                      {r.actual > r.budget ? `${money(r.actual - r.budget)} over` : `${money(r.budget - r.actual)} left`} of {money(r.budget)}
                    </Text>
                  </View>
                ) : (
                  <Text style={{ fontFamily: F.body, fontSize: 11.5, color: C.ink3 }}>{Math.round(r.share * 100)}% of spending · no budget set</Text>
                )}
              </View>
            </PressScale>
          ))}
        </View>
      </Card>
    </View>
  );
}

const pill = { paddingHorizontal: 14, height: 38, borderRadius: R.pill, justifyContent: 'center' as const, backgroundColor: C.paper2 };
const pillText = { fontFamily: F.semi, fontSize: 13, color: C.ink };

// ---------------------------------------------------------------------------- goals

function Goals({ s }: { s: Snapshot }) {
  return (
    <View>
      <SectionTitle title="Savings jars" action={s.goals.length ? 'Manage' : undefined} onAction={() => router.push('/plan')} color={C.blush} />
      {s.goals.length === 0 ? (
        <PressScale onPress={() => router.push('/goal/new')} style={{ backgroundColor: C.card, borderRadius: R.xl, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.ink3 }}>
          <Text style={{ fontSize: 28 }}>🫙</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>Start a savings goal</Text>
            <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2, marginTop: 2 }}>A trip, a laptop, an emergency fund — I’ll cheer you on.</Text>
          </View>
          <ArrowRight size={18} color={C.ink} />
        </PressScale>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, paddingLeft: 18 }} contentContainerStyle={{ gap: 12, paddingRight: 18 }}>
          {s.goals.map((g) => {
            const p = g.target ? g.saved / g.target : 0;
            return (
              <PressScale key={g.id} onPress={() => router.push(`/goal/${g.id}`)} style={{ width: 158, backgroundColor: C.card, borderRadius: R.xl, padding: 14, paddingTop: 12, borderWidth: 1, borderColor: C.lineSoft, alignItems: 'center', ...shadow(1) }}>
                <CoinJar level={p} width={66} tone={p >= 1 ? 'good' : 'mint'} label={g.emoji} />
                <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 14, color: C.ink, marginTop: 8, alignSelf: 'stretch', textAlign: 'center' }}>
                  {g.name}
                </Text>
                <Text style={{ fontFamily: F.body, fontSize: 12, color: C.ink2, marginTop: 2, fontVariant: ['tabular-nums'] }}>
                  {moneyShort(g.saved)} of {moneyShort(g.target)}
                </Text>
                <Text style={{ fontFamily: F.bold, fontSize: 12.5, color: p >= 1 ? '#8A6410' : C.mintInk, marginTop: 6 }}>{p >= 1 ? 'Full! 🎉' : `${Math.round(p * 100)}% full`}</Text>
              </PressScale>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------- recent

function Recent({ items, loading }: { items: any[]; loading: boolean }) {
  return (
    <View>
      <SectionTitle title="Recent activity" action={items.length ? 'All activity' : undefined} onAction={() => router.push('/money')} color={C.mint} />
      <Receipt title={`${items.length} latest`} right={items.length ? `−${money(items.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0))}` : undefined}>
        {loading ? (
          <View style={{ padding: 16, gap: 12 }}>
            <Skeleton h={40} />
            <Skeleton h={40} />
          </View>
        ) : items.length === 0 ? (
          <Txt v="bodySm" center style={{ padding: 20 }}>
            Nothing recorded this month yet.
          </Txt>
        ) : (
          items.map((t, i) => <TxRow key={t.id} t={t} first={i === 0} receipt />)
        )}
      </Receipt>
    </View>
  );
}
