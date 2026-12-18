import { useEffect, useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { C } from '@/theme';

const COLORS = [C.mint, C.sun, C.blush, '#7A62D8', '#3B7DD8', C.mintDeep];

/** A one-shot burst of confetti from the top centre. Reserved for real milestones. */
export function Confetti({ count = 46, run = true }: { count?: number; run?: boolean }) {
  const { width, height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const pieces = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => ({
        x: (Math.random() - 0.5) * width * 1.1,
        y: height * (0.55 + Math.random() * 0.5),
        r: (Math.random() - 0.5) * 900,
        d: Math.random() * 250,
        w: 7 + Math.random() * 6,
        h: 10 + Math.random() * 8,
        c: COLORS[i % COLORS.length],
        round: Math.random() > 0.6,
      })),
    [count, width, height],
  );
  if (!run || reduce) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => (
        <Piece key={i} {...p} originX={width / 2} />
      ))}
    </View>
  );
}

function Piece({ x, y, r, d, w, h, c, round, originX }: { x: number; y: number; r: number; d: number; w: number; h: number; c: string; round: boolean; originX: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(d, withTiming(1, { duration: 1900 + Math.random() * 700, easing: Easing.out(Easing.quad) }));
  }, [t, d]);
  const a = useAnimatedStyle(() => {
    const p = t.value;
    // burst up and out, then fall with gravity
    const up = Math.sin(Math.min(p * 2.2, Math.PI / 2)) * 140;
    return {
      opacity: p < 0.85 ? 1 : (1 - p) / 0.15,
      transform: [{ translateX: originX + x * p }, { translateY: -40 - up + y * p * p }, { rotate: `${r * p}deg` }],
    };
  });
  return <Animated.View style={[{ position: 'absolute', top: 0, left: -w / 2, width: w, height: round ? w : h, borderRadius: round ? w : 2, backgroundColor: c }, a]} />;
}
