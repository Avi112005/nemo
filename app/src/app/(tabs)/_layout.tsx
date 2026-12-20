import { useEffect } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { StyleSheet, Text, View } from 'react-native';
import { Redirect, Tabs, router } from 'expo-router';
import type { ComponentProps } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { House, Target, UserRound, WalletCards } from 'lucide-react-native';
import { Nemo, type NemoMood } from '@/components/nemo/Nemo';
import { PressScale, Skeleton } from '@/components/ui';
import { BlurView } from 'expo-blur';
import { useMe, useNemoHome } from '@/lib/queries';
import { setCurrency } from '@/lib/format';
import { scheduleReminders, DEFAULT_PREFS } from '@/lib/notifications';
import { C, F, shadow } from '@/theme';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

export default function TabsLayout() {
  const me = useMe();
  const profile = me.data?.profile;

  useEffect(() => {
    if (!profile) return;
    setCurrency(profile.currency);
    // Keep scheduled reminders in sync with preferences on every launch.
    void scheduleReminders(profile.notifications ?? DEFAULT_PREFS, { name: profile.name }).catch(() => {});
  }, [profile]);

  if (me.isLoading) return <View style={{ flex: 1, backgroundColor: C.paper, padding: 24, paddingTop: 80, gap: 14 }}><Skeleton h={28} w="60%" /><Skeleton h={220} r={28} /><Skeleton h={90} r={22} /></View>;
  if (profile && !profile.onboarding?.completed) return <Redirect href="/onboarding" />;

  return (
    <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: C.paper } }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="money" options={{ title: 'Money' }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan' }} />
      <Tabs.Screen name="me" options={{ title: 'You' }} />
    </Tabs>
  );
}

const ICONS = { index: House, money: WalletCards, plan: Target, me: UserRound } as const;

/** Floating pill bar. Nemo sits in the middle — always one tap away — wearing the mood of your month. */
function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const home = useNemoHome();
  const mood = (home.data?.mood as NemoMood) ?? 'happy';
  const routes = state.routes;
  const item = (i: number) => {
    const r = routes[i];
    const focused = state.index === i;
    const Icon = ICONS[r.name as keyof typeof ICONS] ?? House;
    const label = ({ index: 'Home', money: 'Money', plan: 'Plan', me: 'You' } as Record<string, string>)[r.name] ?? r.name;
    return (
      <PressScale
        key={r.key}
        hapticKind="select"
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={label}
        onPress={() => {
          if (!focused) navigateToTab(r.key);
        }}
        outerStyle={{ flex: 1 }}
        style={{ alignItems: 'center', justifyContent: 'center', gap: 3, height: 60 }}
      >
        <TabBlob active={focused} />
        <View style={{ zIndex: 1 }}>
          <Icon size={22} color={focused ? C.ink : C.ink3} strokeWidth={focused ? 2.4 : 2} />
        </View>
        <Text style={{ fontFamily: focused ? F.bold : F.semi, fontSize: 11, color: focused ? C.ink : C.ink3 }}>{label}</Text>
      </PressScale>
    );
  };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 34, paddingBottom: Math.max(insets.bottom, 10), paddingHorizontal: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, borderRadius: 30, backgroundColor: 'rgba(255,253,248,0.82)', ...shadow(3) }}>
        {/* The blur clips to the pill, so it sits behind: Nemo rises above the bar and has to stay whole and tappable. */}
        <BlurView intensity={40} tint="light" style={[StyleSheet.absoluteFill, { borderRadius: 30, borderWidth: 1, borderColor: 'rgba(235,226,211,0.9)', overflow: 'hidden' }]} />
        {item(0)}
        {item(1)}
        <View style={{ width: 84, alignSelf: 'stretch', alignItems: 'center' }}>
          <View style={{ position: 'absolute', top: -34, alignItems: 'center' }}>
            <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: C.mintWash, borderWidth: 4, borderColor: C.card, alignItems: 'center', justifyContent: 'center', overflow: 'visible', ...shadow(2) }}>
              <Nemo size={68} mood={mood} shadow={false} onPress={() => router.push('/chat/new')} accessibilityLabel="Talk to Nemo" />
            </View>
            <Text style={{ fontFamily: F.bold, fontSize: 11, color: C.mintInk, marginTop: 1 }}>Ask Nemo</Text>
          </View>
        </View>
        {item(2)}
        {item(3)}
      </View>
    </View>
  );
}

/** Soft mint blob behind the active tab icon — springs in, a little squishy, like Nemo. */
function TabBlob({ active }: { active: boolean }) {
  const v = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    v.value = withSpring(active ? 1 : 0, { damping: 11, stiffness: 220 });
  }, [active, v]);
  const a = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ scaleX: 0.4 + v.value * 0.6 }, { scaleY: 0.6 + v.value * 0.4 }] }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', zIndex: 0, top: 8, width: 46, height: 30, borderRadius: 15, backgroundColor: 'rgba(79,216,196,0.32)' }, a]} />;
}
