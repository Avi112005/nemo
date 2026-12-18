import { useEffect, useId } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { haptic } from '@/lib/haptics';
import { F } from '@/theme';

/**
 * Nemo's coin jar — the brand's own prop (from the official character art),
 * used as the "money left" gauge. Golden liquid fills to the share of budget
 * left, the surface waves, bubbles rise, and a tap sloshes it.
 */

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedG = Animated.createAnimatedComponent(G);

const JAR = 'M 52 44 C 30 48 20 62 20 82 L 20 170 Q 20 194 44 194 L 116 194 Q 140 194 140 170 L 140 82 C 140 62 130 48 108 44 Z';
const TOP = 64; // highest liquid line
const BOTTOM = 192;

export function CoinJar({ level, pace, width = 120, label, tone = 'good' }: { level: number; pace?: number | null; width?: number; label?: string; tone?: 'good' | 'warn' | 'empty' | 'mint' }) {
  const reduce = useReducedMotion();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const target = Math.max(0, Math.min(1, level));
  const fill = useSharedValue(0);
  const phase = useSharedValue(0);
  const amp = useSharedValue(3);
  const tilt = useSharedValue(0);
  const rise = useSharedValue(0);

  useEffect(() => {
    // Pour in on first show, glide on change.
    fill.value = withDelay(250, withTiming(target, { duration: 1400, easing: Easing.out(Easing.cubic) }));
  }, [target, fill]);
  useEffect(() => {
    if (reduce) return;
    phase.value = withRepeat(withTiming(Math.PI * 2, { duration: 3200, easing: Easing.linear }), -1, false);
    rise.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.linear }), -1, false);
  }, [reduce, phase, rise]);

  const slosh = () => {
    haptic('medium');
    if (reduce) return;
    amp.value = withSequence(withTiming(11, { duration: 120 }), withTiming(3, { duration: 1600, easing: Easing.out(Easing.quad) }));
    tilt.value = withSequence(withTiming(-7, { duration: 110 }), withSpring(0, { damping: 4, stiffness: 180, mass: 0.6 }));
  };

  const wave = (offset: number, scale: number) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useAnimatedProps(() => {
      const y = BOTTOM - fill.value * (BOTTOM - TOP);
      let d = `M -10 ${BOTTOM + 10}`;
      for (let x = -10; x <= 170; x += 10) {
        const yy = y + Math.sin(x / 17 + phase.value + offset) * amp.value * scale + Math.sin(x / 7 - phase.value * 1.4) * amp.value * 0.25;
        d += ` L ${x} ${yy.toFixed(2)}`;
      }
      return { d: `${d} L 170 ${BOTTOM + 10} Z` };
    });
  const back = wave(1.8, 0.8);
  const front = wave(0, 1);

  const bubble = (x: number, delay: number, r: number) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useAnimatedProps(() => {
      const surface = BOTTOM - fill.value * (BOTTOM - TOP);
      const p = (rise.value + delay) % 1;
      const cy = BOTTOM - 6 - p * (BOTTOM - 6 - surface);
      return { cy, cx: x + Math.sin(p * 9) * 2, opacity: fill.value > 0.05 ? (1 - p) * 0.7 : 0, r };
    });
  const b1 = bubble(54, 0, 2.6);
  const b2 = bubble(96, 0.4, 1.8);
  const b3 = bubble(118, 0.75, 2.2);

  const coinsProps = useAnimatedProps(() => ({ opacity: fill.value > 0.02 ? 1 : 0.35 }));
  const jarStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${tilt.value}deg` }] }));

  const liquid = tone === 'warn' ? ['#FFC98A', '#F08A3C'] : tone === 'empty' ? ['#FFB3AA', '#F2675A'] : tone === 'mint' ? ['#A6F0E2', '#3CCAB4'] : ['#FFE08A', '#F2B21E'];
  const h = width * (200 / 160);

  return (
    <Pressable onPress={slosh} accessibilityRole="button" accessibilityLabel={`Money jar, ${Math.round(target * 100)} percent full. Tap to shake.`} hitSlop={8}>
      <Animated.View style={[{ width, height: h, transformOrigin: 'center bottom' } as any, jarStyle]}>
        <Svg width={width} height={h} viewBox="0 0 160 200">
          <Defs>
            <ClipPath id={`jar${uid}`}>
              <Path d={JAR} />
            </ClipPath>
            <LinearGradient id={`liq${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={liquid[0]} />
              <Stop offset="1" stopColor={liquid[1]} />
            </LinearGradient>
            <LinearGradient id={`lid${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFE08A" />
              <Stop offset="0.55" stopColor="#F2B21E" />
              <Stop offset="1" stopColor="#C98E0E" />
            </LinearGradient>
            <LinearGradient id={`glass${uid}`} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.55" />
              <Stop offset="0.5" stopColor="#E8FBF7" stopOpacity="0.25" />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.45" />
            </LinearGradient>
          </Defs>

          {/* ground shadow */}
          <Ellipse cx="80" cy="196" rx="58" ry="4" fill="#3C280A" opacity={0.1} />
          {/* glass back */}
          <Path d={JAR} fill={`url(#glass${uid})`} />

          <G clipPath={`url(#jar${uid})`}>
            {/* liquid: a lighter back wave for depth, then the front wave */}
            <AnimatedPath animatedProps={back} fill={liquid[0]} opacity={0.55} />
            <AnimatedPath animatedProps={front} fill={`url(#liq${uid})`} />
            {/* coins resting at the bottom */}
            <AnimatedG animatedProps={coinsProps}>
              {[
                [46, 184, -8],
                [72, 188, 6],
                [100, 186, -4],
                [124, 182, 10],
                [60, 176, 4],
                [88, 178, -10],
                [112, 172, 6],
              ].map(([x, y, r], i) => (
                <G key={i} transform={`rotate(${r} ${x} ${y})`}>
                  <Ellipse cx={x} cy={y + 2} rx="13" ry="5.5" fill="#B9800C" />
                  <Ellipse cx={x} cy={y} rx="13" ry="5.5" fill="#FFD25C" />
                  <Ellipse cx={x} cy={y} rx="8" ry="3" fill="none" stroke="#E5A21A" strokeWidth="1.4" />
                </G>
              ))}
            </AnimatedG>
            <AnimatedCircle animatedProps={b1} fill="#FFFFFF" />
            <AnimatedCircle animatedProps={b2} fill="#FFFFFF" />
            <AnimatedCircle animatedProps={b3} fill="#FFFFFF" />
          </G>

          {/* "today" ruler: where the level should be by now to finish the month on budget */}
          {pace != null && pace > 0 && pace < 1 ? (
            <G>
              <Path d={`M 26 ${BOTTOM - pace * (BOTTOM - TOP)} L 134 ${BOTTOM - pace * (BOTTOM - TOP)}`} stroke="#0E5048" strokeOpacity={0.55} strokeWidth={2} strokeDasharray="5 5" />
              <Path d={`M 140 ${BOTTOM - pace * (BOTTOM - TOP)} l 9 -6 l 0 12 z`} fill="#0E5048" opacity={0.7} />
            </G>
          ) : null}
          {/* glass outline + highlights */}
          <Path d={JAR} fill="none" stroke="#0E5048" strokeOpacity={0.22} strokeWidth={2.5} />
          <Rect x="30" y="86" width="7" height="78" rx="3.5" fill="#FFFFFF" opacity={0.7} />
          <Rect x="30" y="170" width="7" height="8" rx="3.5" fill="#FFFFFF" opacity={0.6} />
          <Rect x="124" y="92" width="4" height="40" rx="2" fill="#FFFFFF" opacity={0.45} />

          {/* neck + gold lid with coin slot */}
          <Rect x="44" y="36" width="72" height="12" rx="5" fill="#DDF5EF" stroke="#0E5048" strokeOpacity={0.18} strokeWidth={2} />
          <Rect x="36" y="10" width="88" height="30" rx="9" fill={`url(#lid${uid})`} />
          <Rect x="40" y="13" width="80" height="6" rx="3" fill="#FFFFFF" opacity={0.45} />
          <Rect x="62" y="22" width="36" height="6" rx="3" fill="#7A5306" opacity={0.65} />
        </Svg>
        {label ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: width * 0.25, right: width * 0.25, top: h * 0.47, alignItems: 'center' }}>
            <View style={{ backgroundColor: '#FFF8EC', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4, transform: [{ rotate: '-4deg' }], borderWidth: 1, borderColor: 'rgba(122,83,6,0.15)' }}>
              <Text style={{ fontFamily: F.bold, fontSize: label.length <= 2 ? width * 0.2 : width * 0.105, color: '#7A5306', textAlign: 'center' }} numberOfLines={1}>
                {label}
              </Text>
            </View>
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}
