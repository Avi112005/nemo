import { memo, useEffect, useId, useImperativeHandle, useRef, forwardRef } from 'react';
import { Pressable, type GestureResponderEvent, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, LinearGradient, Stop } from 'react-native-svg';
import { haptic } from '@/lib/haptics';

/**
 * Nemo — drawn, not pasted. Every feature (brows, eyes, mouth, blush, arms) is a
 * number, so moods blend smoothly into each other with springs, the way
 * Duolingo-style modular characters work. Idle life: breathing, randomised
 * blinks (sometimes double), glances, and a squash-and-stretch reaction on tap.
 */

export type NemoMood =
  | 'neutral'
  | 'happy'
  | 'excited'
  | 'proud'
  | 'concerned'
  | 'thinking'
  | 'listening'
  | 'talking'
  | 'surprised'
  | 'wave'
  | 'sleepy'
  | 'celebrate';

type Face = {
  mouthW: number;
  curve: number;
  open: number;
  brow: number;
  browY: number;
  eye: number;
  squint: number;
  blush: number;
  armL: number;
  armR: number;
  sparkle: number;
  think: number;
  tilt: number;
  lookX: number;
  lookY: number;
};

const BASE: Face = { mouthW: 10, curve: 6, open: 0, brow: 0, browY: 0, eye: 1, squint: 0, blush: 0.7, armL: 28, armR: 28, sparkle: 0, think: 0, tilt: 0, lookX: 0, lookY: 0 };

const MOODS: Record<NemoMood, Partial<Face>> = {
  neutral: { mouthW: 8, curve: 3, blush: 0.5 },
  happy: { mouthW: 11, curve: 8, squint: 0.1, blush: 0.85, brow: -1 },
  talking: { mouthW: 10, curve: 7, open: 3, blush: 0.8 },
  excited: { mouthW: 14, curve: 10, open: 11, brow: -3, browY: -3, eye: 1.08, blush: 1, armL: 145, armR: 145, sparkle: 1 },
  celebrate: { mouthW: 15, curve: 11, open: 13, brow: -3, browY: -4, eye: 1.05, squint: 0.35, blush: 1, armL: 155, armR: 155, sparkle: 1 },
  proud: { mouthW: 13, curve: 9, open: 6, brow: -2, squint: 0.55, blush: 1, armL: 30, armR: 150, sparkle: 1, tilt: -4 },
  wave: { mouthW: 12, curve: 9, open: 4, brow: -2, blush: 0.9, armR: 140, sparkle: 1, tilt: -3 },
  concerned: { mouthW: 9, curve: -4, open: 0, brow: 7, browY: 1, eye: 1.04, blush: 0.35, armL: 16, armR: 16, tilt: 3, lookY: 0.2 },
  thinking: { mouthW: 6, curve: 1, open: 2, brow: -2, browY: -2, eye: 0.96, blush: 0.5, armR: 95, think: 1, tilt: 5, lookX: 0.7, lookY: -0.7 },
  listening: { mouthW: 7, curve: 3, open: 3, brow: -3, browY: -4, eye: 1.12, blush: 0.75, armL: 42, armR: 42, tilt: -3 },
  surprised: { mouthW: 6, curve: 0, open: 14, brow: -4, browY: -6, eye: 1.18, blush: 0.6, armL: 70, armR: 70 },
  sleepy: { mouthW: 6, curve: 2, open: 0, squint: 0.85, blush: 0.45, brow: 2, armL: 20, armR: 20, tilt: 6 },
};

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedG = Animated.createAnimatedComponent(G);

const SPRING = { damping: 15, stiffness: 150, mass: 0.9 };

export type NemoHandle = { react: (kind?: 'tap' | 'cheer' | 'nod' | 'shake') => void; lookAt: (x: number, y: number) => void };

type Props = {
  size?: number;
  mood?: NemoMood;
  /** 0..1 audio level, drives the body while listening (voice mode). */
  level?: SharedValue<number>;
  /** Make the mouth move as if speaking. */
  speaking?: boolean;
  /** No timers/loops — for small repeated avatars. */
  still?: boolean;
  /** Tap to tickle. */
  interactive?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
  shadow?: boolean;
  accessibilityLabel?: string;
};

export const Nemo = memo(
  forwardRef<NemoHandle, Props>(function Nemo(
    { size = 160, mood = 'happy', level, speaking, still, interactive = true, onPress, style, shadow = true, accessibilityLabel },
    ref,
  ) {
    const reduce = useReducedMotion();
    const calm = still || reduce;
    // Unique gradient ids per instance: on web, ids resolve document-wide and a hidden
    // screen's copy would win, leaving this Nemo without a body.
    const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
    const gid = (n: string) => `${n}${uid}`;

    // ---- face params
    const f = {
      mouthW: useSharedValue(BASE.mouthW),
      curve: useSharedValue(BASE.curve),
      open: useSharedValue(0),
      brow: useSharedValue(0),
      browY: useSharedValue(0),
      eye: useSharedValue(1),
      squint: useSharedValue(0),
      blush: useSharedValue(0.7),
      armL: useSharedValue(28),
      armR: useSharedValue(28),
      sparkle: useSharedValue(0),
      think: useSharedValue(0),
      tilt: useSharedValue(0),
      lookX: useSharedValue(0),
      lookY: useSharedValue(0),
    };
    const blink = useSharedValue(1);
    const glanceX = useSharedValue(0);
    const glanceY = useSharedValue(0);
    const talk = useSharedValue(0);
    const wave = useSharedValue(0);
    const breathe = useSharedValue(0);
    const jump = useSharedValue(0);
    const squash = useSharedValue(0);
    const shake = useSharedValue(0);
    const thinkPhase = useSharedValue(0);
    const zero = useSharedValue(0);
    const lvl = level ?? zero;
    const moodRef = useRef(mood);
    moodRef.current = mood;

    // ---- mood → springs
    useEffect(() => {
      const target = { ...BASE, ...MOODS[mood] };
      (Object.keys(f) as (keyof Face)[]).forEach((k) => {
        f[k].value = calm ? target[k] : withSpring(target[k], SPRING);
      });
      if (!calm && (mood === 'wave' || mood === 'celebrate')) {
        wave.value = withRepeat(withSequence(withTiming(1, { duration: 260 }), withTiming(-1, { duration: 260 })), mood === 'wave' ? 5 : -1, true);
      } else {
        cancelAnimation(wave);
        wave.value = withTiming(0, { duration: 200 });
      }
      if (!calm && mood === 'celebrate') {
        jump.value = withRepeat(
          withSequence(withTiming(1, { duration: 280, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }), withDelay(120, withTiming(0, { duration: 1 }))),
          -1,
        );
      } else if (mood !== 'celebrate') {
        cancelAnimation(jump);
        jump.value = withTiming(0, { duration: 200 });
      }
      if (!calm && (mood === 'excited' || mood === 'proud')) {
        // a little hop of joy on arrival
        jump.value = withSequence(withTiming(0.7, { duration: 220, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 260, easing: Easing.bounce }));
      }
      if (!calm && mood === 'concerned') {
        shake.value = withSequence(withTiming(1, { duration: 70 }), withTiming(-1, { duration: 90 }), withTiming(0.6, { duration: 90 }), withTiming(0, { duration: 120 }));
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mood, calm]);

    // ---- idle loops
    useEffect(() => {
      if (calm) return;
      breathe.value = withRepeat(withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }), -1, true);
      thinkPhase.value = withRepeat(withTiming(3, { duration: 1500, easing: Easing.linear }), -1, false);
      let alive = true;
      const timers: ReturnType<typeof setTimeout>[] = [];
      const doBlink = () => {
        if (!alive) return;
        const twice = Math.random() < 0.22;
        blink.value = twice
          ? withSequence(withTiming(0.05, { duration: 70 }), withTiming(1, { duration: 90 }), withTiming(0.05, { duration: 70 }), withTiming(1, { duration: 110 }))
          : withSequence(withTiming(0.05, { duration: 75 }), withTiming(1, { duration: 120 }));
        timers.push(setTimeout(doBlink, 1800 + Math.random() * 4200));
      };
      const doGlance = () => {
        if (!alive) return;
        const m = moodRef.current;
        if (m !== 'thinking' && m !== 'listening') {
          const x = (Math.random() - 0.5) * 1.4;
          const y = (Math.random() - 0.5) * 0.8;
          glanceX.value = withSequence(withTiming(x, { duration: 220 }), withDelay(700 + Math.random() * 900, withTiming(0, { duration: 300 })));
          glanceY.value = withSequence(withTiming(y, { duration: 220 }), withDelay(700 + Math.random() * 900, withTiming(0, { duration: 300 })));
        }
        timers.push(setTimeout(doGlance, 3500 + Math.random() * 4500));
      };
      timers.push(setTimeout(doBlink, 1200));
      timers.push(setTimeout(doGlance, 2500));
      return () => {
        alive = false;
        timers.forEach(clearTimeout);
        cancelAnimation(breathe);
        cancelAnimation(thinkPhase);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [calm]);

    // ---- speaking
    useEffect(() => {
      if (speaking && !calm) {
        talk.value = withRepeat(
          withSequence(withTiming(1, { duration: 110 }), withTiming(0.25, { duration: 90 }), withTiming(0.8, { duration: 120 }), withTiming(0.1, { duration: 100 })),
          -1,
        );
      } else {
        cancelAnimation(talk);
        talk.value = withTiming(0, { duration: 120 });
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [speaking, calm]);

    const react = (kind: 'tap' | 'cheer' | 'nod' | 'shake' = 'tap') => {
      if (reduce) return;
      if (kind === 'shake') {
        shake.value = withSequence(withTiming(1, { duration: 70 }), withTiming(-1, { duration: 90 }), withTiming(1, { duration: 90 }), withTiming(0, { duration: 110 }));
        return;
      }
      if (kind === 'nod') {
        squash.value = withSequence(withTiming(0.35, { duration: 120 }), withSpring(0, { damping: 6, stiffness: 220 }));
        return;
      }
      squash.value = withSequence(withTiming(1, { duration: 90 }), withSpring(0, { damping: 5, stiffness: 260, mass: 0.6 }));
      jump.value = withSequence(withDelay(80, withTiming(kind === 'cheer' ? 1 : 0.55, { duration: 200, easing: Easing.out(Easing.quad) })), withTiming(0, { duration: 260, easing: Easing.bounce }));
      // a quick delighted face, then back to the current mood
      const prevOpen = f.open.value;
      f.squint.value = withSequence(withTiming(0.7, { duration: 120 }), withDelay(500, withSpring(MOODS[moodRef.current].squint ?? 0, SPRING)));
      f.open.value = withSequence(withTiming(Math.max(prevOpen, 9), { duration: 120 }), withDelay(500, withSpring(MOODS[moodRef.current].open ?? 0, SPRING)));
      f.blush.value = withSequence(withTiming(1, { duration: 120 }), withDelay(600, withSpring(MOODS[moodRef.current].blush ?? 0.7, SPRING)));
    };

    useImperativeHandle(ref, () => ({
      react,
      lookAt: (x: number, y: number) => {
        glanceX.value = withTiming(Math.max(-1, Math.min(1, x)), { duration: 200 });
        glanceY.value = withTiming(Math.max(-1, Math.min(1, y)), { duration: 200 });
      },
    }));

    // ---- animated geometry
    const bodyStyle = useAnimatedStyle(() => {
      const b = breathe.value;
      const s = squash.value;
      const l = lvl.value;
      return {
        transform: [
          { translateY: -jump.value * 26 },
          { translateX: shake.value * 5 },
          { rotate: `${f.tilt.value + shake.value * 3}deg` },
          { scaleX: 1 + b * 0.012 + s * 0.12 - jump.value * 0.04 + l * 0.05 },
          { scaleY: 1 - b * 0.018 - s * 0.14 + jump.value * 0.06 + l * 0.07 },
        ],
      };
    });
    const shadowStyle = useAnimatedStyle(() => ({
      transform: [{ scaleX: 1 - jump.value * 0.3 + squash.value * 0.1 }],
      opacity: 1 - jump.value * 0.45,
    }));

    const lx = () => {
      'worklet';
      return (f.lookX.value + glanceX.value) * 4.5;
    };
    const ly = () => {
      'worklet';
      return (f.lookY.value + glanceY.value) * 3.5;
    };

    const eyeProps = (cx: number) =>
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useAnimatedProps(() => {
        const sq = 1 - f.squint.value * 0.7;
        return {
          cx: cx + lx(),
          cy: 104 + ly() + f.squint.value * 2,
          rx: 11.5 * f.eye.value,
          ry: Math.max(0.8, 13.5 * f.eye.value * blink.value * sq),
        };
      });
    const eyeL = eyeProps(76);
    const eyeR = eyeProps(124);
    const hiProps = (cx: number, dx: number, dy: number, r: number) =>
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useAnimatedProps(() => ({
        cx: cx + dx + lx() * 1.1,
        cy: 104 + dy + ly() * 1.1 - f.squint.value * 2,
        r: r * f.eye.value,
        opacity: blink.value > 0.5 && f.squint.value < 0.6 ? 1 : 0,
      }));
    const hiL1 = hiProps(76, -3.5, -5, 4);
    const hiL2 = hiProps(76, 4, 4.5, 1.8);
    const hiR1 = hiProps(124, -3.5, -5, 4);
    const hiR2 = hiProps(124, 4, 4.5, 1.8);

    const browProps = (ex: number, side: -1 | 1) =>
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useAnimatedProps(() => {
        const by = 80 + f.browY.value - (f.eye.value - 1) * 18;
        const t = f.brow.value;
        const outerX = ex + side * -10;
        const innerX = ex + side * 9;
        return { d: `M ${outerX} ${by + t * 0.25} Q ${ex} ${by - 4.5} ${innerX} ${by - t}` };
      });
    const browL = browProps(76, 1);
    const browR = browProps(124, -1);

    const mouthProps = useAnimatedProps(() => {
      const cx = 100;
      const y = 128;
      const w = f.mouthW.value;
      const open = f.open.value + talk.value * 9;
      const c = f.curve.value;
      const up = y + c * (1 - Math.min(open / 10, 1) * 0.75);
      const low = y + c + open * 1.5;
      return { d: `M ${cx - w} ${y} Q ${cx} ${up} ${cx + w} ${y} Q ${cx} ${low} ${cx - w} ${y} Z` };
    });

    const blushProps = useAnimatedProps(() => ({ opacity: f.blush.value * 0.85 }));

    const armProps = (sx: number, side: -1 | 1, a: SharedValue<number>) =>
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useAnimatedProps(() => {
        const isWaving = side === 1 ? 1 : moodIsCelebrateWorklet(f.armL.value);
        const ang = ((a.value + wave.value * 22 * (a.value > 90 ? isWaving : 0)) * Math.PI) / 180;
        const len = 25;
        const ex = sx + side * Math.sin(ang) * len;
        const ey = 124 + Math.cos(ang) * len;
        return { d: `M ${sx} 124 L ${ex} ${ey}` };
      });
    const armL = armProps(42, -1, f.armL);
    const armR = armProps(158, 1, f.armR);

    const sparkleProps = useAnimatedProps(() => ({ opacity: f.sparkle.value, transform: [{ scale: 0.6 + f.sparkle.value * 0.4 }] }) as any);
    const sparkleOpacity = useAnimatedProps(() => ({ opacity: f.sparkle.value }));
    const dot = (i: number) =>
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useAnimatedProps(() => {
        const p = (thinkPhase.value - i + 3) % 3;
        return { opacity: f.think.value * (p < 1 ? 0.35 + p * 0.65 : p < 2 ? 1 - (p - 1) * 0.5 : 0.35) };
      });
    const d0 = dot(0);
    const d1 = dot(1);
    const d2 = dot(2);
    void sparkleProps;

    const onPressIn = (e: GestureResponderEvent) => {
      if (!interactive) return;
      const { locationX, locationY } = e.nativeEvent;
      glanceX.value = withTiming(((locationX / size) * 2 - 1) * 0.9, { duration: 120 });
      glanceY.value = withTiming(((locationY / size) * 2 - 1) * 0.9, { duration: 120 });
    };
    const handlePress = () => {
      if (interactive) {
        haptic('light');
        react('tap');
        glanceX.value = withDelay(500, withTiming(0, { duration: 300 }));
        glanceY.value = withDelay(500, withTiming(0, { duration: 300 }));
      }
      onPress?.();
    };

    return (
      <Pressable
        onPressIn={onPressIn}
        onPress={handlePress}
        disabled={!interactive && !onPress}
        accessibilityRole={onPress ? 'button' : 'image'}
        accessibilityLabel={accessibilityLabel ?? `Nemo looks ${mood}`}
        style={[{ width: size, height: size }, style]}
      >
        {shadow && (
          <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: -size * 0.015, alignItems: 'center' }, shadowStyle]}>
            <Svg width={size * 0.62} height={size * 0.1}>
              <Defs>
                <RadialGradient id={gid('nemoShadow')} cx="50%" cy="50%" rx="50%" ry="50%">
                  <Stop offset="0" stopColor="#174F48" stopOpacity="0.28" />
                  <Stop offset="0.6" stopColor="#174F48" stopOpacity="0.12" />
                  <Stop offset="1" stopColor="#174F48" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Ellipse cx={size * 0.31} cy={size * 0.05} rx={size * 0.31} ry={size * 0.05} fill={`url(#${gid('nemoShadow')})`} />
            </Svg>
          </Animated.View>
        )}
        <Animated.View style={[{ width: size, height: size, transformOrigin: 'center bottom' } as any, bodyStyle]}>
          <Svg width={size} height={size} viewBox="0 0 200 200">
            <Defs>
              <RadialGradient id={gid('nemoBody')} cx="38%" cy="28%" rx="72%" ry="78%">
                <Stop offset="0" stopColor="#B4F5EA" />
                <Stop offset="0.38" stopColor="#6FE0CE" />
                <Stop offset="0.78" stopColor="#3CCAB4" />
                <Stop offset="1" stopColor="#25B29D" />
              </RadialGradient>
              <LinearGradient id={gid('nemoLimb')} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#5BD9C5" />
                <Stop offset="1" stopColor="#2DBBA6" />
              </LinearGradient>
              <RadialGradient id={gid('nemoBlush')} cx="50%" cy="50%" rx="50%" ry="50%">
                <Stop offset="0" stopColor="#FF8E99" stopOpacity="0.95" />
                <Stop offset="1" stopColor="#FF8E99" stopOpacity="0" />
              </RadialGradient>
            </Defs>

            {/* feet */}
            <Ellipse cx="80" cy="174" rx="15" ry="10" fill={`url(#${gid('nemoLimb')})`} />
            <Ellipse cx="120" cy="174" rx="15" ry="10" fill={`url(#${gid('nemoLimb')})`} />
            {/* arms (behind body so they read as attached) */}
            <AnimatedPath animatedProps={armL} stroke={`url(#${gid('nemoLimb')})`} strokeWidth={19} strokeLinecap="round" fill="none" />
            <AnimatedPath animatedProps={armR} stroke={`url(#${gid('nemoLimb')})`} strokeWidth={19} strokeLinecap="round" fill="none" />
            {/* body */}
            <Ellipse cx="100" cy="110" rx="70" ry="64" fill={`url(#${gid('nemoBody')})`} />
            {/* rim light + gloss */}
            <Path d="M 52 70 Q 70 46 104 44" stroke="#FFFFFF" strokeOpacity={0.55} strokeWidth={9} strokeLinecap="round" fill="none" />
            <Ellipse cx="66" cy="66" rx="9" ry="5" fill="#FFFFFF" opacity={0.75} transform="rotate(-35 66 66)" />
            <Path d="M 150 150 Q 132 170 100 172" stroke="#1A9C89" strokeOpacity={0.25} strokeWidth={6} strokeLinecap="round" fill="none" />

            {/* blush */}
            <AnimatedG animatedProps={blushProps}>
              <Ellipse cx="57" cy="124" rx="15" ry="9.5" fill={`url(#${gid('nemoBlush')})`} />
              <Ellipse cx="143" cy="124" rx="15" ry="9.5" fill={`url(#${gid('nemoBlush')})`} />
            </AnimatedG>

            {/* brows */}
            <AnimatedPath animatedProps={browL} stroke="#2B4A45" strokeWidth={4} strokeLinecap="round" fill="none" />
            <AnimatedPath animatedProps={browR} stroke="#2B4A45" strokeWidth={4} strokeLinecap="round" fill="none" />

            {/* eyes */}
            <AnimatedEllipse animatedProps={eyeL} fill="#22171A" />
            <AnimatedEllipse animatedProps={eyeR} fill="#22171A" />
            <AnimatedCircle animatedProps={hiL1} fill="#FFFFFF" />
            <AnimatedCircle animatedProps={hiL2} fill="#FFFFFF" />
            <AnimatedCircle animatedProps={hiR1} fill="#FFFFFF" />
            <AnimatedCircle animatedProps={hiR2} fill="#FFFFFF" />

            {/* mouth */}
            <AnimatedPath animatedProps={mouthProps} fill="#5B2330" stroke="#3A1C22" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />

            {/* sparkle lines, like the brand art */}
            <AnimatedG animatedProps={sparkleOpacity}>
              <Path d="M 160 30 L 165 16" stroke={'#FFC53D'} strokeWidth={6} strokeLinecap="round" />
              <Path d="M 172 42 L 186 32" stroke={'#FFC53D'} strokeWidth={6} strokeLinecap="round" />
              <Path d="M 176 58 L 191 57" stroke={'#FFC53D'} strokeWidth={6} strokeLinecap="round" />
            </AnimatedG>

            {/* thinking dots */}
            <AnimatedCircle animatedProps={d0} cx={160} cy={46} r={5} fill="#0B5E55" />
            <AnimatedCircle animatedProps={d1} cx={174} cy={34} r={6} fill="#0B5E55" />
            <AnimatedCircle animatedProps={d2} cx={190} cy={20} r={7} fill="#0B5E55" />
          </Svg>
        </Animated.View>
      </Pressable>
    );
  }),
);

function moodIsCelebrateWorklet(armL: number) {
  'worklet';
  return armL > 120 ? 1 : 0;
}
