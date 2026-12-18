import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { Perforation, Receipt } from '@/components/Receipt';
import { Amount, SectionTitle } from '@/components/Brand';
import { haptic } from '@/lib/haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react-native';
import { Nemo, type NemoMood } from '@/components/nemo/Nemo';
import { MonthBars } from '@/components/charts';
import { Card, ErrorState, IconButton, PressScale, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import { useSnapshot } from '@/lib/queries';
import { money, monthLabel, shiftMonth } from '@/lib/format';
import { C, F, R, cat } from '@/theme';

/** Month in review — where the monthly-summary notification lands. */
export default function Summary() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [month, setMonth] = useState<string | undefined>();
  const base = useSnapshot();
  // A review is about a finished month: default to last month when this one is still running.
  const defaultMonth = base.data ? (base.data.isCurrentMonth && base.data.months.includes(shiftMonth(base.data.month, -1)) ? shiftMonth(base.data.month, -1) : base.data.month) : undefined;
  const snap = useSnapshot(month ?? defaultMonth);
  const history = useQuery({ queryKey: ['history'], queryFn: () => api<{ month: string; income: number; spent: number }[]>('/history') });
  const s = snap.data;
  const m = month ?? s?.month;

  const prev = useMemo(() => {
    if (!s) return null;
    const p = history.data?.find((h) => h.month === shiftMonth(s.month, -1));
    return p ?? null;
  }, [history.data, s]);
  const net = s ? (s.income.actual || s.income.stated) - s.spent.actual : 0;
  const mood: NemoMood = !s ? 'thinking' : net < 0 ? 'concerned' : net > (s.income.actual || s.income.stated) * 0.2 ? 'proud' : 'happy';
  const verdict = !s
    ? ''
    : net < 0
      ? `${s.isCurrentMonth ? 'So far you’ve' : 'You'} spent ${money(-net)} more than came in. Let’s find the leak together.`
      : `${s.isCurrentMonth ? 'So far you’ve kept' : 'You kept'} ${money(net)} of what came in${prev ? `, and spent ${s.spent.actual > prev.spent ? `${money(s.spent.actual - prev.spent)} more` : `${money(prev.spent - s.spent.actual)} less`} than the month before` : ''}.`;

  const income = s ? s.income.actual || s.income.stated : 0;
  // Honest stamp: overspending wins over a nice savings rate.
  const stamp =
    !s || net < 0
      ? { text: 'IN THE RED', color: C.coral }
      : s.budget.left != null && s.budget.left < 0
        ? { text: 'OVER BUDGET', color: '#D9701F' }
        : income && net / income >= 0.2
          ? { text: `KEPT ${Math.round((net / income) * 100)}%`, color: C.mintDeep }
          : { text: 'ON TRACK', color: C.mintDeep };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: insets.bottom + 40 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}>
          <ArrowLeft size={20} color={C.ink} />
        </IconButton>
        {m ? (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton label="Previous month" tone="clear" onPress={() => s?.months.some((x) => x < m) && setMonth(shiftMonth(m, -1))} style={{ opacity: s?.months.some((x) => x < m) ? 1 : 0.25 }}>
              <ChevronLeft size={18} color={C.ink} />
            </IconButton>
            <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: C.ink }}>{monthLabel(m)}</Text>
            <IconButton label="Next month" tone="clear" onPress={() => s && !s.isCurrentMonth && setMonth(shiftMonth(m, 1))} style={{ opacity: s && !s.isCurrentMonth ? 1 : 0.25 }}>
              <ChevronRight size={18} color={C.ink} />
            </IconButton>
          </View>
        ) : null}
      </View>

      {snap.isLoading ? (
        <View style={{ gap: 14, marginTop: 20 }}>
          <Skeleton h={200} r={28} />
          <Skeleton h={180} r={22} />
        </View>
      ) : !s ? (
        <ErrorState message={(snap.error as Error)?.message ?? ''} onRetry={() => snap.refetch()} />
      ) : (
        <>
          <Animated.View entering={FadeInDown} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
            <Nemo size={92} mood={mood} />
            <Text style={{ flex: 1, fontFamily: F.display, fontSize: 21, lineHeight: 27, letterSpacing: -0.3, color: C.ink }}>{verdict}</Text>
          </Animated.View>

          {/* The month, printed as a receipt */}
          <Animated.View entering={FadeInDown.delay(150).springify().damping(18)} style={{ marginTop: 18, transform: [{ rotate: '0.6deg' }] }}>
            <Receipt>
              <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 12 }}>
                <Text style={{ fontFamily: F.displayBold, fontSize: 26, letterSpacing: -1, color: C.ink }}>nemo</Text>
                <Text style={{ fontFamily: F.bold, fontSize: 10.5, letterSpacing: 2.2, color: C.ink2, marginTop: 2 }}>MONTH IN REVIEW · {s.monthLabel.toUpperCase()}</Text>
              </View>
              <Perforation />
              <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 7 }}>
                <ReceiptLine label="Came in" value={money(s.income.actual || s.income.stated)} note={!s.income.actual ? 'est.' : undefined} strong />
                {s.spent.byCategory
                  .filter((r) => r.actual > 0)
                  .slice(0, 7)
                  .map((r) => (
                    <ReceiptLine key={r.category} label={r.label} value={`−${money(r.actual)}`} dot={cat(r.category).color} over={!!r.budget && r.actual > r.budget} />
                  ))}
                {s.spent.byCategory.filter((r) => r.actual > 0).length > 7 ? <ReceiptLine label="Everything else" value={`−${money(s.spent.byCategory.filter((r) => r.actual > 0).slice(7).reduce((a, r) => a + r.actual, 0))}`} dot={C.ink3} /> : null}
              </View>
              <Perforation />
              <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 6 }}>
                <ReceiptLine label="Total out" value={`−${money(s.spent.actual)}`} strong />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 4 }}>
                  <Text style={{ fontFamily: F.bold, fontSize: 12, letterSpacing: 1.6, color: C.ink2 }}>KEPT</Text>
                  <Amount value={net} size={34} color={net < 0 ? C.coral : C.mintDeep} />
                </View>
              </View>
              <Perforation />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14 }}>
                <View style={{ gap: 6, flexShrink: 1 }}>
                  <Barcode seed={s.month} />
                  <Text style={{ fontFamily: F.bold, fontSize: 9.5, letterSpacing: 1.6, color: C.ink3 }}>{stamp.text === 'IN THE RED' || stamp.text === 'OVER BUDGET' ? 'NEXT MONTH IS A FRESH START' : 'THANK YOU FOR SAVING WITH NEMO'}</Text>
                </View>
                <Stamp text={stamp.text} color={stamp.color} />
              </View>
            </Receipt>
          </Animated.View>

          {history.data && history.data.length > 1 ? (
            <>
              <SectionTitle title="Spending, last months" color={C.mint} />
              <Card>
                <MonthBars width={Math.min(width, 480) - 36 - 38} data={history.data.slice(-6).map((h) => ({ label: monthLabel(h.month, false), value: h.spent }))} highlight={history.data.slice(-6).findIndex((h) => h.month === s.month)} />
              </Card>
            </>
          ) : null}

          {s.insights.length ? (
            <>
              <SectionTitle title="Worth knowing" />
              <View style={{ gap: 10 }}>
                {s.insights.slice(0, 3).map((i) => (
                  <View key={i.id} style={{ backgroundColor: i.tone === 'warn' ? '#FFF4F1' : i.tone === 'good' ? C.mintWash : '#FFF8E6', borderRadius: R.lg, padding: 14 }}>
                    <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: C.ink }}>{i.title}</Text>
                    <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2, marginTop: 3 }}>{i.body}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          <PressScale onPress={() => router.push({ pathname: '/chat/new', params: { q: `How did I do in ${s.monthLabel}, and what should I change next month?` } })} style={{ marginTop: 22, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.ink, borderRadius: R.pill, height: 56, justifyContent: 'center' }}>
            <Sparkles size={18} color={C.mint} />
            <Text style={{ fontFamily: F.bold, fontSize: 15.5, color: '#fff' }}>Plan next month with Nemo</Text>
          </PressScale>
        </>
      )}
    </ScrollView>
  );
}

function ReceiptLine({ label, value, dot, note, strong, over }: { label: string; value: string; dot?: string; note?: string; strong?: boolean; over?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} /> : null}
      <Text style={{ flex: 1, fontFamily: strong ? F.bold : F.semi, fontSize: 13, letterSpacing: 0.6, color: C.ink, textTransform: 'uppercase' }} numberOfLines={1}>
        {label}
        {note ? <Text style={{ color: C.ink3 }}> · {note}</Text> : null}
        {over ? <Text style={{ color: C.coral }}> · over</Text> : null}
      </Text>
      <Text style={{ fontFamily: strong ? F.bold : F.semi, fontSize: 13.5, color: C.ink, fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

/** Decorative barcode, deterministic per month. */
function Barcode({ seed }: { seed: string }) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const bars = Array.from({ length: 30 }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    return { w: 1 + (h % 3), gap: 1 + ((h >> 3) % 2), key: i };
  });
  return (
    <View style={{ flexDirection: 'row', height: 34, alignItems: 'stretch' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {bars.map((b) => (
        <View key={b.key} style={{ width: b.w, marginRight: b.gap, backgroundColor: C.ink, opacity: 0.85 }} />
      ))}
    </View>
  );
}

/** Rubber stamp that thumps onto the receipt. */
function Stamp({ text, color }: { text: string; color: string }) {
  const sc = useSharedValue(1.9);
  const op = useSharedValue(0);
  useEffect(() => {
    op.value = withDelay(700, withTiming(0.9, { duration: 120 }));
    sc.value = withDelay(700, withSpring(1, { damping: 9, stiffness: 240 }));
    const t = setTimeout(() => haptic('heavy'), 820);
    return () => clearTimeout(t);
  }, [op, sc]);
  const a = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ rotate: '-12deg' }, { scale: sc.value }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ marginLeft: 10, borderWidth: 3, borderColor: color, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 }, a]}>
      <Text style={{ fontFamily: F.heavy, fontSize: 15, letterSpacing: 2, color }}>{text}</Text>
    </Animated.View>
  );
}
