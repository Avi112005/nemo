import { Text, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { router } from 'expo-router';
import { Bar, CatIcon, Est, PressScale } from './ui';
import { StackedBar } from './charts';
import { CoinJar } from './CoinJar';
import { money, moneyShort, shortDate } from '@/lib/format';
import { C, F, R, cat } from '@/theme';

/** Rich, tappable cards that Nemo attaches to answers — the numbers behind the words. */
export function ChatCard({ card }: { card: { type: string; data: any } }) {
  const d = card.data ?? {};
  const body = (() => {
    switch (card.type) {
      case 'overview':
        return (
          <PressScale onPress={() => router.push('/(tabs)')} scaleTo={0.98}>
            <Head title={`${d.month}`} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={big(d.left != null && d.left < 0 ? C.coral : C.ink)}>{d.left != null ? money(d.left) : '—'}</Text>
                  {d.leftBasis === 'estimate' ? <Est /> : null}
                </View>
                <Text style={sub}>left after spending</Text>
              </View>
              {d.budget ? <CoinJar level={Math.max(0, d.budgetLeft ?? 0) / d.budget} width={46} tone={(d.budgetLeft ?? 0) <= 0 ? 'empty' : 'good'} /> : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Kv k="Income" v={money(d.income)} />
              <Kv k="Spent" v={money(d.spent)} />
              {d.dailyAllowance ? <Kv k="Per day" v={money(d.dailyAllowance)} /> : d.budgetLeft != null ? <Kv k="Budget left" v={money(d.budgetLeft)} /> : null}
            </View>
          </PressScale>
        );
      case 'categories': {
        const rows = (d.categories ?? []).filter((r: any) => r.actual > 0);
        return (
          <PressScale onPress={() => router.push('/money')} scaleTo={0.98}>
            <Head title={`Spending · ${d.month}`} right={money(d.total)} />
            <StackedBar rows={rows} total={d.total} height={10} />
            <View style={{ gap: 8, marginTop: 12 }}>
              {rows.slice(0, 5).map((r: any) => (
                <View key={r.category} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: cat(r.category).color }} />
                  <Text style={[row, { flex: 1 }]}>{r.label}</Text>
                  <Text style={[row, { color: C.ink2 }]}>{Math.round(r.share * 100)}%</Text>
                  <Text style={[row, { fontFamily: F.bold, width: 78, textAlign: 'right' }]}>{money(r.actual)}</Text>
                </View>
              ))}
            </View>
          </PressScale>
        );
      }
      case 'transactions':
        return (
          <PressScale onPress={() => router.push('/money')} scaleTo={0.98}>
            <Head title={d.title} right={`${d.count} · ${money(d.total)}`} />
            <View style={{ gap: 10 }}>
              {(d.items ?? []).map((t: any) => (
                <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <CatIcon category={t.category} size={30} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={row}>
                      {t.description}
                    </Text>
                    <Text style={{ fontFamily: F.body, fontSize: 11.5, color: C.ink3 }}>{shortDate(t.date)}</Text>
                  </View>
                  <Text style={[row, { fontFamily: F.bold, color: t.type === 'income' ? C.mintDeep : C.ink }]}>{money(t.type === 'income' ? t.amount : -t.amount)}</Text>
                </View>
              ))}
            </View>
          </PressScale>
        );
      case 'subscriptions':
        return (
          <View>
            <Head title="Subscriptions" right={`${money(d.monthly)}/mo`} />
            <View style={{ gap: 9 }}>
              {(d.items ?? []).map((s: any) => (
                <View key={s.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <CatIcon category="subscriptions" size={28} />
                  <Text numberOfLines={1} style={[row, { flex: 1 }]}>
                    {s.name}
                  </Text>
                  <Text style={[row, { fontFamily: F.bold }]}>{money(s.amount)}</Text>
                </View>
              ))}
            </View>
          </View>
        );
      case 'goals':
        return (
          <PressScale onPress={() => router.push('/plan')} scaleTo={0.98}>
            <Head title="Goals & budgets" />
            <View style={{ gap: 12 }}>
              {(d.goals ?? []).slice(0, 3).map((g: any) => (
                <View key={g.id} style={{ gap: 5 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={row}>
                      {g.emoji} {g.name}
                    </Text>
                    <Text style={[row, { color: C.ink2 }]}>
                      {moneyShort(g.saved)} / {moneyShort(g.target)}
                    </Text>
                  </View>
                  <Bar value={g.saved / g.target} height={6} />
                </View>
              ))}
              {(d.budgets ?? []).slice(0, 3).map((b: any) => (
                <View key={b.category} style={{ gap: 5 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={row}>{b.label} budget</Text>
                    <Text style={[row, { color: b.actual > b.budget ? C.coral : C.ink2 }]}>
                      {moneyShort(b.actual)} / {moneyShort(b.budget)}
                    </Text>
                  </View>
                  <Bar value={b.actual / b.budget} height={6} color={cat(b.category).color} over={b.actual > b.budget} />
                </View>
              ))}
            </View>
          </PressScale>
        );
      case 'afford': {
        const v = d.verdict as string;
        const tone = v === 'yes' ? { bg: C.mintWash, fg: C.mintInk, t: 'Fits this month' } : v === 'tight' ? { bg: C.sunTint, fg: '#6B5214', t: 'Possible, but tight' } : v === 'no' ? { bg: C.coralTint, fg: '#8E2C22', t: 'Doesn’t fit this month' } : { bg: C.paper2, fg: C.ink2, t: 'Not enough data' };
        return (
          <View>
            <View style={{ alignSelf: 'flex-start', backgroundColor: tone.bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.pill, marginBottom: 10 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 12, color: tone.fg }}>{tone.t}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Kv k="Now" v={d.availableBefore != null ? money(d.availableBefore) : '—'} />
              <Kv k={d.item ? `After ${d.item}` : 'After'} v={d.availableAfter != null ? money(d.availableAfter) : '—'} warn={d.availableAfter < 0} />
              {d.dailyAllowanceAfter != null ? <Kv k="Per day after" v={money(d.dailyAllowanceAfter)} /> : null}
            </View>
            <Text style={[sub, { marginTop: 8 }]}>Based on your {d.basis} for the next {d.daysLeft} days.</Text>
          </View>
        );
      }
      case 'savings_plan':
        if (!d.available) return null;
        return (
          <View>
            <Head title="Paycheck split" right={money(d.income)} />
            <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2 }}>
              <View style={{ flex: d.needs, backgroundColor: '#3B7DD8' }} />
              <View style={{ flex: d.wants, backgroundColor: '#F08A3C' }} />
              <View style={{ flex: Math.max(d.recommendedSaving, 1), backgroundColor: C.mintDeep }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Kv k="Essentials" v={money(d.needs)} dot="#3B7DD8" />
              <Kv k="Extras" v={money(d.wants)} dot="#F08A3C" />
              <Kv k={`Save ${d.recommendedPct}%`} v={money(d.recommendedSaving)} dot={C.mintDeep} />
            </View>
          </View>
        );
      case 'commitments':
        return (
          <View>
            <Head title="Fixed commitments" right={`${money(d.totalMonthly)}/mo`} />
            <View style={{ gap: 9 }}>
              {(d.items ?? []).map((x: any) => (
                <View key={x.label} style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={row}>{x.label}</Text>
                    <Text style={[row, { fontFamily: F.bold }]}>{money(x.amount)}</Text>
                  </View>
                  <Bar value={d.totalMonthly ? x.amount / d.totalMonthly : 0} height={5} color={C.plum} />
                </View>
              ))}
            </View>
          </View>
        );
    }
    return null;
  })();
  if (!body) return null;
  return (
    <Animated.View entering={FadeInUp.delay(200).springify().damping(18)} style={{ backgroundColor: C.card, borderRadius: R.lg, padding: 14, borderWidth: 1, borderColor: C.lineSoft, marginTop: 8 }}>
      {body}
    </Animated.View>
  );
}

function Head({ title, right }: { title: string; right?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
      <Text style={{ fontFamily: F.bold, fontSize: 11.5, letterSpacing: 0.8, textTransform: 'uppercase', color: C.ink3 }}>{title}</Text>
      {right ? <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.ink }}>{right}</Text> : null}
    </View>
  );
}
function Kv({ k, v, warn, dot }: { k: string; v: string; warn?: boolean; dot?: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.paper, borderRadius: 12, padding: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        {dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} /> : null}
        <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 11, color: C.ink2 }}>
          {k}
        </Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.bold, fontSize: 14.5, color: warn ? C.coral : C.ink, marginTop: 2, fontVariant: ['tabular-nums'] }}>
        {v}
      </Text>
    </View>
  );
}
const big = (color: string) => ({ fontFamily: F.display, fontSize: 30, letterSpacing: -0.8, color, fontVariant: ['tabular-nums' as const] });
const sub = { fontFamily: F.body, fontSize: 12.5, color: C.ink2 };
const row = { fontFamily: F.semi, fontSize: 13.5, color: C.ink };
