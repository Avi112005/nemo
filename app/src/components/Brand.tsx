import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { C, F } from '@/theme';
import { currency, symbol } from '@/lib/format';

/**
 * Nemo's visual signatures: editorial money (small raised currency, serif
 * digits that count up), a hand-drawn squiggle, washi tape, and paper grain.
 */

const group = (n: number, c: string) => {
  const s = Math.round(Math.abs(n)).toString();
  if (c === 'INR' && s.length > 3) return `${s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${s.slice(-3)}`;
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

/** ₹ raised and small, digits large in Fraunces; counts from the last value. */
export function Amount({ value, size = 48, color = C.ink, sign, animate = true, style }: { value: number; size?: number; color?: string; sign?: boolean; animate?: boolean; style?: StyleProp<ViewStyle> }) {
  const [shown, setShown] = useState(animate ? 0 : value);
  useEffect(() => {
    if (!animate) return setShown(value);
    const from = shown;
    const start = Date.now();
    let raf = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / 950);
      const e = 1 - Math.pow(1 - t, 3);
      setShown(from + (value - from) * e);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, animate]);
  const c = currency();
  const neg = value < 0;
  const digit: TextStyle = { fontFamily: F.display, fontSize: size, lineHeight: size * 1.08, letterSpacing: -size * 0.035, color, fontVariant: ['tabular-nums'] };
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'flex-start' }, style]} accessible accessibilityLabel={`${neg ? 'minus ' : ''}${symbol(c)}${group(value, c)}`}>
      {neg || sign ? <Text style={[digit, { fontSize: size * 0.72, marginTop: size * 0.12, marginRight: 2 }]}>{neg ? '−' : '+'}</Text> : null}
      <Text style={{ fontFamily: F.semi, fontSize: size * 0.4, color, opacity: 0.78, marginTop: size * 0.16, marginRight: size * 0.05 }}>{symbol(c).trim()}</Text>
      <Text style={digit}>{group(shown, c)}</Text>
    </View>
  );
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** A hand-drawn wavy underline that draws itself in. */
export function Squiggle({ width = 64, color = C.sun, delay = 150, style }: { width?: number; color?: string; delay?: number; style?: StyleProp<ViewStyle> }) {
  const len = width * 1.35;
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [p, delay]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - p.value) }));
  const seg = width / 4;
  const d = `M 2 6 Q ${seg * 0.5} 1 ${seg} 6 T ${seg * 2} 6 T ${seg * 3} 6 T ${width - 2} 6`;
  return (
    <Svg width={width} height={10} style={style}>
      <AnimatedPath d={d} stroke={color} strokeWidth={3.2} strokeLinecap="round" fill="none" strokeDasharray={`${len} ${len}`} animatedProps={props} />
    </Svg>
  );
}

/** Section title in the editorial serif with a squiggle — replaces generic bold headers. */
export function SectionTitle({ title, action, onAction, color = C.sun, style }: { title: string; action?: string; onAction?: () => void; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 30, marginBottom: 14 }, style]}>
      <View>
        <Text style={{ fontFamily: F.display, fontSize: 22, letterSpacing: -0.4, color: C.ink }}>{title}</Text>
        <Squiggle width={Math.min(90, title.length * 7)} color={color} style={{ marginTop: 1 }} />
      </View>
      {action ? (
        <Text onPress={onAction} suppressHighlighting accessibilityRole="button" style={{ fontFamily: F.bold, fontSize: 13, color: C.mintInk, paddingVertical: 4 }}>
          {action} →
        </Text>
      ) : null}
    </View>
  );
}

/** A strip of semi-transparent washi tape, for Nemo's sticky notes. */
export function Tape({ color = 'rgba(255,197,61,0.55)', rotate = -3, style }: { color?: string; rotate?: number; style?: StyleProp<ViewStyle> }) {
  return <View pointerEvents="none" style={[{ position: 'absolute', top: -9, alignSelf: 'center', width: 64, height: 18, backgroundColor: color, borderRadius: 2, transform: [{ rotate: `${rotate}deg` }] }, style]} />;
}

/**
 * Very subtle printed-paper grain over the whole app. It sits above every screen, so it must
 * let touches through, and on Android only a View can: an Image ignores `pointerEvents` and
 * would swallow every tap in the app.
 */
export function PaperGrain() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={require('../../assets/images/grain.png')} resizeMode="repeat" style={{ width: '100%', height: '100%', opacity: 0.35 }} />
    </View>
  );
}
