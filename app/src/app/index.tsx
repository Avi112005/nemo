import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeInUp, FadeOut, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Nemo, type NemoMood, type NemoHandle } from '@/components/nemo/Nemo';
import { CoinJar } from '@/components/CoinJar';
import { Squiggle } from '@/components/Brand';
import { Button, Txt, toast } from '@/components/ui';
import { C, F, R, cat, shadow } from '@/theme';
import { api, useAuth } from '@/lib/api';
import { haptic } from '@/lib/haptics';

const SLIDES: { eyebrow: string; title: string; body: string; mood: NemoMood }[] = [
  { eyebrow: 'See it', title: 'Know exactly where\nyour money goes', body: 'Add a few numbers or drop in a bank statement. Nemo sorts every rupee into a clear picture.', mood: 'happy' },
  { eyebrow: 'Plan it', title: 'Know what you can\nspend — today', body: 'A budget that adjusts as you go, savings goals that fill up, and gentle alerts before you overshoot.', mood: 'proud' },
  { eyebrow: 'Ask it', title: 'Ask Nemo anything,\nin plain words', body: '“Can I afford this?” “Where can I cut back?” Real answers from your real numbers. Never made up.', mood: 'talking' },
];

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const width = Math.min(winW, 480);
  // Fit Nemo into the space above the slide copy and buttons (~450px), on any screen height.
  const area = Math.max(150, Math.min(230, winH - insets.top - insets.bottom - 470));
  const areaTop = Math.max(insets.top + 36, (winH - insets.bottom - 450 - area) / 2 + 10);
  const [stage, setStage] = useState<'splash' | 'intro'>('splash');
  const [index, setIndex] = useState(0);
  const [demoLoading, setDemoLoading] = useState(false);
  const nemoRef = useRef<NemoHandle>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const signIn = useAuth((s) => s.signIn);

  // Splash choreography: drop in → land → wave → settle into intro.
  const drop = useSharedValue(-260);
  const word = useSharedValue(0);
  const lift = useSharedValue(0);
  const [splashMood, setSplashMood] = useState<NemoMood>('surprised');
  useEffect(() => {
    drop.value = withSpring(0, { damping: 9, stiffness: 120, mass: 1 });
    word.value = withDelay(500, withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) }));
    const t1 = setTimeout(() => {
      haptic('light');
      setSplashMood('wave');
    }, 650);
    const t2 = setTimeout(() => {
      lift.value = withTiming(1, { duration: 650, easing: Easing.inOut(Easing.cubic) });
      setStage('intro');
    }, 2300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [drop, word, lift]);

  const nemoWrap = useAnimatedStyle(() => ({
    transform: [{ translateY: drop.value }, { scale: 1 - lift.value * 0.04 }],
  }));
  const wordStyle = useAnimatedStyle(() => ({
    opacity: word.value * (1 - lift.value),
    transform: [{ translateY: (1 - word.value) * 18 - lift.value * 30 }],
  }));

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index && i >= 0 && i < SLIDES.length) {
      setIndex(i);
      haptic('select');
      nemoRef.current?.react('nod');
    }
  };
  const next = () => {
    if (index < SLIDES.length - 1) scroller.current?.scrollTo({ x: (index + 1) * width, animated: true });
    else router.push('/auth/sign-up');
  };

  const demo = async () => {
    setDemoLoading(true);
    try {
      const r = await api('/auth/demo', { method: 'POST' });
      haptic('success');
      await signIn(r.token, r.user, true);
    } catch (e: any) {
      toast({ title: 'Couldn’t open the demo', body: e.message, tone: 'warn' });
    } finally {
      setDemoLoading(false);
    }
  };

  const mood = stage === 'splash' ? splashMood : SLIDES[index].mood;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Backdrop />

      {/* Nemo — shared across splash and intro */}
      <Animated.View style={[styles.nemoArea, { top: areaTop, width: area, height: area }, nemoWrap]}>
        <View style={{ position: 'absolute', top: -10, bottom: -10, left: -70, right: -70 }} pointerEvents="none">
          <Vignette index={stage === 'intro' ? index : -1} />
        </View>
        <Nemo ref={nemoRef} size={area * 0.91} mood={mood} speaking={stage === 'intro' && index === 2} accessibilityLabel="Nemo, your money companion" />
      </Animated.View>

      <Animated.View style={[styles.wordmark, { top: areaTop + area + 16 }, wordStyle]} pointerEvents="none">
        <Text style={styles.word}>nemo</Text>
        <Squiggle width={120} delay={900} style={{ marginTop: -8, marginBottom: 4 }} />
        <Txt v="body" color={C.ink2} center>
          your money, finally making sense
        </Txt>
      </Animated.View>

      {stage === 'intro' && (
        <Animated.View entering={FadeIn.duration(500).delay(250)} style={{ flex: 1, justifyContent: 'flex-end' }}>
          <ScrollView
            ref={scroller}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={16}
            style={{ flexGrow: 0 }}
          >
            {SLIDES.map((s, i) => (
              <View key={s.title} style={{ width, paddingHorizontal: 28 }}>
                <Txt v="eyebrow" color={C.mintDeep}>
                  {`0${i + 1} — ${s.eyebrow}`}
                </Txt>
                <Txt v="h1" style={{ marginTop: 10, fontSize: 34, lineHeight: 40 }}>
                  {s.title}
                </Txt>
                <Txt v="body" color={C.ink2} style={{ marginTop: 12, fontSize: 16, lineHeight: 24 }}>
                  {s.body}
                </Txt>
              </View>
            ))}
          </ScrollView>

          <View style={styles.dots}>
            {SLIDES.map((_, i) => (
              <Dot key={i} active={i === index} />
            ))}
          </View>

          <View style={{ paddingHorizontal: 24, paddingBottom: Math.max(insets.bottom, 16) + 8, gap: 10 }}>
            <Button title={index < SLIDES.length - 1 ? 'Continue' : 'Create my account'} onPress={next} />
            <Button title="I already have an account" variant="ghost" onPress={() => router.push('/auth/sign-in')} />
            <Pressable onPress={demo} disabled={demoLoading} style={styles.demo} accessibilityRole="button" accessibilityLabel="Explore with sample data">
              <Text style={{ fontFamily: F.semi, fontSize: 13.5, color: C.ink2 }}>
                {demoLoading ? 'Setting up a sample account…' : 'Just looking? '}
                {!demoLoading && <Text style={{ color: C.mintInk, fontFamily: F.bold, textDecorationLine: 'underline' }}>Explore with sample data</Text>}
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

function Dot({ active }: { active: boolean }) {
  const w = useSharedValue(active ? 22 : 7);
  useEffect(() => {
    w.value = withSpring(active ? 22 : 7, { damping: 16, stiffness: 220 });
  }, [active, w]);
  const a = useAnimatedStyle(() => ({ width: w.value }));
  return <Animated.View style={[{ height: 7, borderRadius: 4, backgroundColor: active ? C.ink : C.line }, a]} />;
}

/** Soft sun and mint blobs drifting behind Nemo. */
function Backdrop() {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 9000, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [t]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: t.value * 30 }, { translateY: t.value * -20 }] }));
  const b = useAnimatedStyle(() => ({ transform: [{ translateX: t.value * -24 }, { translateY: t.value * 26 }] }));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[{ position: 'absolute', top: 40, right: -80, width: 260, height: 260, borderRadius: 130, backgroundColor: C.sunTint, opacity: 0.8 }, a]} />
      <Animated.View style={[{ position: 'absolute', top: 210, left: -110, width: 280, height: 280, borderRadius: 140, backgroundColor: C.mintTint, opacity: 0.85 }, b]} />
    </View>
  );
}

/** Small live examples that float around Nemo on each intro slide. */
function Vignette({ index }: { index: number }) {
  if (index < 0) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {index === 0 && (
        <Animated.View key="v0" entering={FadeIn.duration(350)} exiting={FadeOut.duration(200)} style={StyleSheet.absoluteFill}>
          <Floating style={{ left: -6, top: 4 }} delay={0}>
            <CatChip k="dining" amount="₹3,793" />
          </Floating>
          <Floating style={{ right: -10, top: 100 }} delay={400}>
            <CatChip k="housing" amount="₹22,000" />
          </Floating>
          <Floating style={{ left: -4, bottom: 16 }} delay={800}>
            <CatChip k="subscriptions" amount="₹2,867" />
          </Floating>
        </Animated.View>
      )}
      {index === 1 && (
        <Animated.View key="v1" entering={FadeIn.duration(350)} exiting={FadeOut.duration(200)} style={StyleSheet.absoluteFill}>
          <Floating style={{ right: -6, top: 20 }} delay={0}>
            <View style={[styles.mini, { backgroundColor: C.night }]}>
              <Text style={{ fontFamily: F.semi, fontSize: 10.5, color: 'rgba(255,255,255,0.6)' }}>Safe to spend today</Text>
              <Text style={{ fontFamily: F.display, fontSize: 22, color: '#fff' }}>₹736</Text>
            </View>
          </Floating>
          <Floating style={{ left: -2, top: 70 }} delay={500}>
            <CoinJar level={0.62} pace={0.45} width={64} tone="good" label="62%" />
          </Floating>
        </Animated.View>
      )}
      {index === 2 && (
        <Animated.View key="v2" entering={FadeInDown.duration(380)} exiting={FadeOut.duration(200)} style={StyleSheet.absoluteFill}>
          <Floating style={{ left: -4, top: 0 }} delay={0}>
            <View style={[styles.bubble, { backgroundColor: C.ink }]}>
              <Text style={{ fontFamily: F.semi, fontSize: 12.5, color: '#fff' }}>Can I afford new shoes?</Text>
            </View>
          </Floating>
          <Floating style={{ right: -6, bottom: 10 }} delay={600}>
            <View style={[styles.bubble, { backgroundColor: '#fff', maxWidth: 170 }]}>
              <Text style={{ fontFamily: F.semi, fontSize: 12.5, color: C.ink }}>Yes — you’d still have ₹6,040 left this month 👟</Text>
            </View>
          </Floating>
        </Animated.View>
      )}
    </View>
  );
}

function CatChip({ k, amount }: { k: string; amount: string }) {
  const c = cat(k);
  return (
    <View style={[styles.mini, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }]}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.color }} />
      <Text style={{ fontFamily: F.semi, fontSize: 12, color: C.ink }}>{c.label}</Text>
      <Text style={{ fontFamily: F.bold, fontSize: 12, color: C.ink2 }}>{amount}</Text>
    </View>
  );
}

function Floating({ children, style, delay }: { children: React.ReactNode; style: any; delay: number }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(delay, withRepeat(withSequence(withTiming(-6, { duration: 1600, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1600, easing: Easing.inOut(Easing.sin) })), -1));
  }, [y, delay]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View entering={FadeInUp.delay(delay / 2).springify()} style={[{ position: 'absolute' }, style]}>
      <Animated.View style={a}>{children}</Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.paper },
  nemoArea: { position: 'absolute', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  wordmark: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 6 },
  word: { fontFamily: F.displayBold, fontSize: 64, letterSpacing: -2.5, color: C.ink },
  dots: { flexDirection: 'row', gap: 6, paddingHorizontal: 28, marginTop: 22, marginBottom: 22 },
  demo: { alignItems: 'center', paddingVertical: 6 },
  mini: { backgroundColor: '#fff', borderRadius: R.md, paddingHorizontal: 12, paddingVertical: 10, ...shadow(2) },
  bubble: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 9, ...shadow(2) },
});
