import { useEffect } from 'react';
import { Platform, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts, Fraunces_500Medium_Italic, Fraunces_600SemiBold, Fraunces_700Bold } from '@expo-google-fonts/fraunces';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useAuth, useNet, warmUp } from '@/lib/api';
import { Nemo } from '@/components/nemo/Nemo';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { queryClient } from '@/lib/queries';
import { useNotificationRouting } from '@/lib/notifications';
import { ToastHost } from '@/components/ui';
import { PaperGrain } from '@/components/Brand';
import { C, F } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 300, fade: true });

// Web preview: hide desktop scrollbars so it feels like the phone app.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const el = document.createElement('style');
  el.textContent = '*{scrollbar-width:none}*::-webkit-scrollbar{display:none}';
  document.head.appendChild(el);
}

warmUp();

/** Shown only while a request is unusually slow — e.g. a free server waking from sleep. */
function WakingBanner() {
  const slow = useNet((s) => s.slow);
  const insets = useSafeAreaInsets();
  if (!slow) return null;
  return (
    <Animated.View entering={FadeInUp} exiting={FadeOutUp} pointerEvents="none" style={{ position: 'absolute', top: insets.top + 8, left: 0, right: 0, alignItems: 'center', zIndex: 999 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.night, borderRadius: 999, paddingLeft: 6, paddingRight: 16, paddingVertical: 6 }}>
        <Nemo size={30} mood="sleepy" shadow={false} interactive={false} />
        <Text style={{ fontFamily: F.semi, fontSize: 13, color: '#fff' }}>Nemo is waking up… first load can take a moment</Text>
      </View>
    </Animated.View>
  );
}

function Toasts() {
  const insets = useSafeAreaInsets();
  return <ToastHost top={insets.top} />;
}

const sheet = { presentation: 'transparentModal' as const, animation: 'none' as const, contentStyle: { backgroundColor: 'transparent' } };

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Fraunces_500Medium_Italic,
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const { ready, token, hydrate } = useAuth();
  useEffect(() => {
    hydrate();
  }, [hydrate]);
  useEffect(() => {
    if (fontsLoaded && ready) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, ready]);
  useNotificationRouting(!!token);

  if (!fontsLoaded || !ready) return <View style={{ flex: 1, backgroundColor: C.paper }} />;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.paper }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          <View style={[{ flex: 1 }, Platform.OS === 'web' ? ({ maxWidth: 480, width: '100%', alignSelf: 'center', overflow: 'hidden' } as any) : null]}>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.paper }, animation: 'slide_from_right' }}>
              <Stack.Protected guard={!token}>
                <Stack.Screen name="index" options={{ animation: 'fade' }} />
                <Stack.Screen name="auth" />
              </Stack.Protected>
              <Stack.Protected guard={!!token}>
                <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
                <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
                <Stack.Screen name="chat" />
                <Stack.Screen name="settings" />
                <Stack.Screen name="summary" />
                <Stack.Screen name="tx" options={sheet} />
                <Stack.Screen name="income" options={sheet} />
                <Stack.Screen name="budget" options={sheet} />
                <Stack.Screen name="goal" options={sheet} />
                <Stack.Screen name="pause" options={sheet} />
              </Stack.Protected>
            </Stack>
            <PaperGrain />
            <WakingBanner />
            <Toasts />
          </View>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
