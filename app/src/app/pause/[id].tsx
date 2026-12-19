import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Moon, ShoppingBag } from 'lucide-react-native';
import { Sheet, sheetClose } from '@/components/Sheet';
import { Nemo } from '@/components/nemo/Nemo';
import { CoinJar } from '@/components/CoinJar';
import { Confetti } from '@/components/Confetti';
import { Button, Skeleton, Txt, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { invalidateMoney, usePause, useSnapshot, type Pause } from '@/lib/queries';
import { cancelPauseReminder, sinceLabel } from '@/lib/pauses';
import { haptic } from '@/lib/haptics';
import { money } from '@/lib/format';
import { C, F, R, shadow } from '@/theme';

/** The "sleep on it" decision: buy it after all, or skip it and feed a savings jar. */
export default function PauseSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pause = usePause(id);
  if (pause.isLoading)
    return (
      <Sheet>
        <View style={{ alignItems: 'center', gap: 12, paddingVertical: 20 }}>
          <Skeleton h={110} w={110} r={55} />
          <Skeleton h={28} w="70%" />
          <Skeleton h={120} />
        </View>
      </Sheet>
    );
  if (!pause.data)
    return (
      <Sheet title="Reminder not found">
        <Txt v="body">This reminder no longer exists — it may have been removed.</Txt>
      </Sheet>
    );
  return <Decision p={pause.data} />;
}

function Decision({ p }: { p: Pause }) {
  const qc = useQueryClient();
  const snap = useSnapshot();
  const [busy, setBusy] = useState<'skip' | 'buy' | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [decidedNow, setDecidedNow] = useState(false);
  const g = p.impact.goal;
  const s = snap.data;
  const budgetLeft = s ? (s.budget.left ?? s.leftThisMonth) : null;
  useEffect(() => {
    if (!celebrate) return;
    const t = setTimeout(() => setCelebrate(false), 4200);
    return () => clearTimeout(t);
  }, [celebrate]);

  const decide = async (decision: 'skip' | 'buy') => {
    setBusy(decision);
    try {
      const r = await api<{ pause: Pause; goal: any; justCompleted: boolean }>(`/pauses/${p.id}/decide`, { body: { decision } });
      await cancelPauseReminder(p.id);
      qc.setQueryData(['pause', p.id], r.pause);
      await invalidateMoney(qc);
      setDecidedNow(true);
      if (decision === 'skip') {
        haptic('success');
        setCelebrate(true);
      } else haptic('light');
    } catch (e: any) {
      haptic('error');
      toast({ title: 'Couldn’t save that', body: e.message, tone: 'warn' });
      void qc.invalidateQueries({ queryKey: ['pause', p.id] });
    } finally {
      setBusy(null);
    }
  };

  // ---------------------------------------------------------------- decided
  if (p.status !== 'waiting') {
    const skipped = p.status === 'skipped';
    const savedNow = g ? Math.min(g.target, g.saved) : 0;
    return (
      <View style={StyleSheet.absoluteFill}>
        <Sheet
          footer={
            <View style={{ gap: 8 }}>
              {!skipped ? <Button title={`Log ${money(p.amount)} as an expense`} icon={<ShoppingBag size={17} color="#fff" />} onPress={() => router.replace({ pathname: '/tx/new', params: { amount: String(p.amount), description: cap(p.item), category: 'shopping' } })} /> : null}
              <Button title="Done" variant={skipped ? 'primary' : 'ghost'} onPress={sheetClose} />
            </View>
          }
        >
          <View style={{ alignItems: 'center', paddingTop: 4 }}>
            {skipped && g ? (
              <Animated.View entering={ZoomIn.springify().damping(14)} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
                <Nemo size={104} mood={celebrate ? 'celebrate' : 'proud'} />
                <CoinJar level={g.target ? savedNow / g.target : 0} width={84} tone="mint" label={g.emoji} />
              </Animated.View>
            ) : (
              <Animated.View entering={ZoomIn.springify().damping(14)}>
                <Nemo size={120} mood={skipped ? 'proud' : 'happy'} />
              </Animated.View>
            )}
            <Animated.Text entering={FadeInDown.delay(120)} style={{ fontFamily: F.display, fontSize: 28, letterSpacing: -0.6, color: C.ink, marginTop: 12, textAlign: 'center' }}>
              {skipped ? (decidedNow ? 'Smart move.' : 'You skipped it.') : 'Enjoy it!'}
            </Animated.Text>
            <Animated.Text entering={FadeInDown.delay(200)} style={{ fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.ink2, marginTop: 8, textAlign: 'center', paddingHorizontal: 8 }}>
              {skipped
                ? g
                  ? `${money(p.amount)} went into ${g.emoji} ${g.name}${p.impact.daysCloser && !p.impact.completesGoal ? ` — that’s ${p.impact.daysCloser} day${p.impact.daysCloser === 1 ? '' : 's'} closer` : ''}. It’s now ${Math.round((savedNow / g.target) * 100)}% full.`
                  : `${money(p.amount)} stays in your budget this month. Future you says thanks.`
                : `You slept on it and still wanted the ${p.item}. That’s a decision, not an impulse — no guilt. Want me to log it so your numbers stay right?`}
            </Animated.Text>
            {skipped && g && savedNow >= g.target ? (
              <Animated.View entering={FadeIn.delay(400)} style={{ marginTop: 14, backgroundColor: C.sunTint, borderRadius: R.pill, paddingHorizontal: 14, paddingVertical: 7 }}>
                <Text style={{ fontFamily: F.bold, fontSize: 13, color: '#6B5214' }}>{g.name} is fully funded! 🎉</Text>
              </Animated.View>
            ) : null}
          </View>
        </Sheet>
        {celebrate ? <Confetti /> : null}
      </View>
    );
  }

  // ---------------------------------------------------------------- waiting
  const after = budgetLeft != null ? budgetLeft - p.amount : null;
  const newLevel = g && g.target ? Math.min(1, (g.saved + p.amount) / g.target) : 0;
  return (
    <Sheet
      footer={
        <View style={{ gap: 8 }}>
          <Button title={g ? `Skip it — save ${money(p.amount)}` : 'Skip it'} variant="mint" loading={busy === 'skip'} disabled={!!busy} onPress={() => decide('skip')} />
          <Button title="I still want it" variant="secondary" loading={busy === 'buy'} disabled={!!busy} onPress={() => decide('buy')} />
        </View>
      }
    >
      <View style={{ alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.night, paddingHorizontal: 12, paddingVertical: 5, borderRadius: R.pill }}>
          <Moon size={13} color={C.sun} fill={C.sun} />
          <Text style={{ fontFamily: F.bold, fontSize: 11.5, letterSpacing: 0.6, color: '#fff' }}>YOU SLEPT ON IT · {sinceLabel(p.created_at).toUpperCase()}</Text>
        </View>
        <Animated.View entering={ZoomIn.springify().damping(15)} style={{ marginTop: 12 }}>
          <Nemo size={112} mood="thinking" />
        </Animated.View>
        <Text style={{ fontFamily: F.display, fontSize: 27, lineHeight: 33, letterSpacing: -0.6, color: C.ink, textAlign: 'center', marginTop: 8 }}>Still want the {p.item}?</Text>
        <Text style={{ fontFamily: F.displayItalic, fontSize: 15, color: C.ink2, marginTop: 4 }}>{money(p.amount)} · here’s what each choice does</Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
        {/* Buy */}
        <Animated.View entering={FadeInDown.delay(120).springify().damping(18)} style={[styles.choice, { backgroundColor: C.card, borderColor: C.line }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <ShoppingBag size={15} color={C.ink2} />
            <Text style={styles.choiceLabel}>Buy it</Text>
          </View>
          <Text style={[styles.choiceBig, { color: C.ink }]}>−{money(p.amount)}</Text>
          <Text style={styles.choiceSub}>
            {after == null ? 'from this month’s money' : after < 0 ? `puts you ${money(-after)} over this month` : `leaves ${money(after)} for this month`}
          </Text>
        </Animated.View>
        {/* Skip */}
        <Animated.View entering={FadeInDown.delay(200).springify().damping(18)} style={[styles.choice, { backgroundColor: C.mintWash, borderColor: C.mint }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Moon size={15} color={C.mintInk} />
            <Text style={[styles.choiceLabel, { color: C.mintInk }]}>Skip it</Text>
          </View>
          {g ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
              <CoinJar level={newLevel} width={40} tone="mint" label={g.emoji} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.choiceBig, { marginTop: 0, color: C.mintInk }]} numberOfLines={1} adjustsFontSizeToFit>
                  +{money(p.amount)}
                </Text>
                <Text style={[styles.choiceSub, { color: C.mintInk }]} numberOfLines={2}>
                  to {g.name}
                </Text>
              </View>
            </View>
          ) : (
            <>
              <Text style={[styles.choiceBig, { color: C.mintInk }]}>+{money(p.amount)}</Text>
              <Text style={styles.choiceSub}>stays in your budget</Text>
            </>
          )}
        </Animated.View>
      </View>

      {g ? (
        <Animated.View entering={FadeIn.delay(320)} style={{ marginTop: 12, backgroundColor: C.sunTint, borderRadius: R.md, padding: 12 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 13.5, lineHeight: 19, color: '#6B5214' }}>
            {p.impact.completesGoal
              ? `Skipping it fills your ${g.name} jar completely. 🎉`
              : p.impact.daysCloser
                ? `That’s ${p.impact.daysCloser} day${p.impact.daysCloser === 1 ? '' : 's'} closer to ${g.name} — at ${p.impact.pace?.basis === 'goal' ? 'your' : 'my suggested'} ${money(p.impact.pace?.monthly ?? 0)}/month pace.`
                : `${g.name} would go from ${Math.round((g.saved / g.target) * 100)}% to ${Math.round(newLevel * 100)}% full.`}
          </Text>
        </Animated.View>
      ) : null}
    </Sheet>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const styles = StyleSheet.create({
  choice: { flex: 1, borderRadius: R.lg, borderWidth: 1.5, padding: 12, minHeight: 118, ...shadow(1) },
  choiceLabel: { fontFamily: F.bold, fontSize: 12, letterSpacing: 0.5, textTransform: 'uppercase', color: C.ink2 },
  choiceBig: { fontFamily: F.display, fontSize: 22, letterSpacing: -0.4, marginTop: 8, fontVariant: ['tabular-nums'] },
  choiceSub: { fontFamily: F.semi, fontSize: 12, lineHeight: 16, color: C.ink2, marginTop: 3 },
});
