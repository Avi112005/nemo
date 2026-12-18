import { forwardRef, useEffect, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Nemo, type NemoHandle, type NemoMood } from './nemo/Nemo';
import { C, F, shadow } from '@/theme';

/**
 * The Nemo member card — a small keepsake. Shown on the profile, and built
 * live during sign-up as the user types their name.
 */
export const MemberCard = forwardRef<NemoHandle, { name?: string; placeholder?: string; line?: string; eyebrow: string; mood?: NemoMood; children?: ReactNode; bump?: unknown }>(function MemberCard(
  { name, placeholder = 'Your name', line, eyebrow, mood = 'wave', children, bump },
  ref,
) {
  // A little "stamp" bounce whenever the card's content changes.
  const s = useSharedValue(1);
  useEffect(() => {
    s.value = withSequence(withTiming(1.018, { duration: 90 }), withSpring(1, { damping: 9, stiffness: 260 }));
  }, [bump, s]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Animated.View style={[{ borderRadius: 26, ...shadow(2) }, a]}>
      <View style={{ borderRadius: 26, overflow: 'hidden' }}>
        <LinearGradient colors={['#E9FAF5', '#BDEFE3']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 20, minHeight: 176 }}>
          <View style={{ position: 'absolute', right: -26, bottom: -34 }}>
            <Nemo ref={ref} size={150} mood={mood} shadow={false} />
          </View>
          <View style={{ position: 'absolute', top: 18, right: 18, width: 14, height: 14, borderRadius: 7, backgroundColor: C.paper, borderWidth: 1, borderColor: 'rgba(14,80,72,0.15)' }} />
          <Text style={{ fontFamily: F.bold, fontSize: 10.5, letterSpacing: 1.8, color: C.mintInk }}>{eyebrow}</Text>
          <Text numberOfLines={1} style={{ fontFamily: F.display, fontSize: 28, letterSpacing: -0.6, color: name ? C.ink : 'rgba(20,33,31,0.28)', marginTop: 8, maxWidth: '64%' }}>
            {name || placeholder}
          </Text>
          {line ? (
            <Text style={{ fontFamily: F.body, fontSize: 13, color: C.ink2, marginTop: 2, maxWidth: '62%' }} numberOfLines={1}>
              {line}
            </Text>
          ) : null}
          {children}
        </LinearGradient>
      </View>
    </Animated.View>
  );
});
