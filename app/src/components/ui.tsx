import { forwardRef, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextInputInstance,
  type HostInstance,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { create } from 'zustand';
import {
  Banknote,
  BookOpen,
  Briefcase,
  Car,
  ChartLine,
  Ellipsis,
  Gift,
  HeartPulse,
  House,
  Landmark,
  Laptop,
  Plus,
  Repeat,
  ShoppingBag,
  ShoppingBasket,
  Store,
  Ticket,
  Undo2,
  UtensilsCrossed,
  Zap,
  type LucideIcon,
} from 'lucide-react-native';
import { C, F, R, T, cat, shadow } from '@/theme';
import { haptic } from '@/lib/haptics';
import { money } from '@/lib/format';
import { Nemo } from './nemo/Nemo';

// ---------------------------------------------------------------- text

type TxtProps = { v?: keyof typeof T; style?: StyleProp<TextStyle>; children?: ReactNode; numberOfLines?: number; color?: string; center?: boolean; selectable?: boolean };
export function Txt({ v = 'body', style, children, numberOfLines, color, center, selectable }: TxtProps) {
  return (
    <Text selectable={selectable} numberOfLines={numberOfLines} style={[T[v], color ? { color } : null, center ? { textAlign: 'center' } : null, style]}>
      {children}
    </Text>
  );
}

// ---------------------------------------------------------------- pressables

export const PressScale = forwardRef<HostInstance, PressableProps & { style?: StyleProp<ViewStyle>; outerStyle?: StyleProp<ViewStyle>; scaleTo?: number; hapticKind?: Parameters<typeof haptic>[0] | false }>(
  function PressScale({ style, outerStyle, scaleTo = 0.97, hapticKind = 'light', onPressIn, onPressOut, onPress, children, ...rest }, ref) {
    const s = useSharedValue(1);
    const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
    // Layout props belong on the outer pressable so flex rows behave as expected.
    const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
    const outer: ViewStyle = {};
    const inner: ViewStyle = { ...flat };
    for (const k of ['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical', 'position', 'top', 'left', 'right', 'bottom'] as const) {
      if (flat[k] !== undefined) {
        (outer as any)[k] = flat[k];
        delete (inner as any)[k];
      }
    }
    if (typeof flat.width === 'string') {
      // Percentage widths are relative to the row, so they belong on the outer pressable.
      (outer as any).width = flat.width;
      (inner as any).width = '100%';
    }
    if (flat.flex !== undefined || flat.flexGrow !== undefined) (inner as any).flexGrow = 1;
    return (
      <Pressable
        ref={ref}
        {...rest}
        style={[outer, outerStyle]}
        onPressIn={(e) => {
          s.value = withSpring(scaleTo, { damping: 20, stiffness: 400 });
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          s.value = withSpring(1, { damping: 14, stiffness: 300 });
          onPressOut?.(e);
        }}
        onPress={(e) => {
          if (hapticKind) haptic(hapticKind);
          onPress?.(e);
        }}
      >
        {(state) => <Animated.View style={[inner, a]}>{typeof children === 'function' ? children(state) : children}</Animated.View>}
      </Pressable>
    );
  },
);

type BtnProps = {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'mint' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
};
export function Button({ title, onPress, variant = 'primary', loading, disabled, icon, style, small }: BtnProps) {
  const palette = {
    primary: { bg: C.ink, fg: C.inkInverse, border: C.ink },
    mint: { bg: C.mint, fg: C.mintInk, border: C.mint },
    secondary: { bg: C.card, fg: C.ink, border: C.line },
    ghost: { bg: 'transparent', fg: C.ink, border: 'transparent' },
    danger: { bg: C.coralTint, fg: '#B63A2E', border: C.coralTint },
  }[variant];
  const off = disabled || loading;
  return (
    <PressScale
      onPress={off ? undefined : onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={[
        {
          height: small ? 42 : 56,
          paddingHorizontal: small ? 16 : 24,
          borderRadius: R.pill,
          backgroundColor: palette.bg,
          borderWidth: variant === 'secondary' ? 1.5 : 0,
          borderColor: palette.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          opacity: disabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon}
          <Text style={{ fontFamily: F.bold, fontSize: small ? 14 : 16, color: palette.fg, letterSpacing: -0.1 }}>{title}</Text>
        </>
      )}
    </PressScale>
  );
}

export function IconButton({ onPress, children, label, style, tone = 'card' }: { onPress?: () => void; children: ReactNode; label: string; style?: StyleProp<ViewStyle>; tone?: 'card' | 'clear' | 'ink' }) {
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={[
        {
          width: 42,
          height: 42,
          borderRadius: 21,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tone === 'card' ? C.card : tone === 'ink' ? C.ink : 'transparent',
          borderWidth: tone === 'card' ? 1 : 0,
          borderColor: C.lineSoft,
        },
        style,
      ]}
    >
      {children}
    </PressScale>
  );
}

// ---------------------------------------------------------------- surfaces

export function Card({ children, style, onPress, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; padded?: boolean }) {
  const base: ViewStyle = { backgroundColor: C.card, borderRadius: R.xl, padding: padded ? 18 : 0, borderWidth: 1, borderColor: C.lineSoft, ...shadow(1) };
  if (onPress)
    return (
      <PressScale onPress={onPress} scaleTo={0.985} style={[base, style]}>
        {children}
      </PressScale>
    );
  return <View style={[base, style]}>{children}</View>;
}

export function SectionHeader({ title, action, onAction, style }: { title: string; action?: string; onAction?: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12, marginTop: 28 }, style]}>
      <Txt v="h3">{title}</Txt>
      {action ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button">
          <Txt v="label" color={C.mintInk} style={{ fontFamily: F.bold }}>
            {action}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- chips & badges

export function Chip({ label, selected, onPress, icon, style, tone = 'default' }: { label: string; selected?: boolean; onPress?: () => void; icon?: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'default' | 'soft' }) {
  return (
    <PressScale
      onPress={onPress}
      hapticKind="select"
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: 14,
          height: 38,
          borderRadius: R.pill,
          backgroundColor: selected ? C.ink : tone === 'soft' ? C.paper2 : C.card,
          borderWidth: 1.5,
          borderColor: selected ? C.ink : C.line,
        },
        style,
      ]}
    >
      {icon}
      <Text style={{ fontFamily: F.semi, fontSize: 14, color: selected ? C.inkInverse : C.ink }}>{label}</Text>
    </PressScale>
  );
}

/** Marks a number as an estimate (from onboarding answers or a projection). */
export function Est({ label = 'est.', dark }: { label?: string; dark?: boolean }) {
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1.5,
        borderRadius: 6,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: dark ? 'rgba(255,255,255,0.45)' : C.ink3,
        alignSelf: 'center',
      }}
      accessibilityLabel="estimate"
    >
      <Text style={{ fontFamily: F.bold, fontSize: 10, letterSpacing: 0.4, color: dark ? 'rgba(255,255,255,0.75)' : C.ink2 }}>{label}</Text>
    </View>
  );
}

export function Pill({ children, color = C.mintInk, bg = C.mintTint, style }: { children: ReactNode; color?: string; bg?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.pill, backgroundColor: bg, alignSelf: 'flex-start' }, style]}>
      <Text style={{ fontFamily: F.bold, fontSize: 12, color }}>{children}</Text>
    </View>
  );
}

// ---------------------------------------------------------------- categories

const ICONS: Record<string, LucideIcon> = {
  home: House,
  basket: ShoppingBasket,
  bowl: UtensilsCrossed,
  car: Car,
  bolt: Zap,
  bag: ShoppingBag,
  ticket: Ticket,
  repeat: Repeat,
  heart: HeartPulse,
  book: BookOpen,
  bank: Landmark,
  dots: Ellipsis,
  briefcase: Briefcase,
  laptop: Laptop,
  store: Store,
  chart: ChartLine,
  gift: Gift,
  undo: Undo2,
  plus: Plus,
  cash: Banknote,
};

export function CatIcon({ category, size = 40 }: { category: string; size?: number }) {
  const c = cat(category);
  const Icon = ICONS[c.icon] ?? Ellipsis;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.36, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={size * 0.48} color={c.color} strokeWidth={2.2} />
    </View>
  );
}

// ---------------------------------------------------------------- progress

export function Bar({ value, color = C.mint, track = C.paper2, height = 8, over }: { value: number; color?: string; track?: string; height?: number; over?: boolean }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(Math.max(0, Math.min(1, value)), { duration: 700, easing: Easing.out(Easing.cubic) });
  }, [value, w]);
  const a = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track, overflow: 'hidden' }}>
      <Animated.View style={[{ height, borderRadius: height, backgroundColor: over ? C.coral : color }, a]} />
    </View>
  );
}

// ---------------------------------------------------------------- money

/** Rolling number: counts from the previous value to the new one. */
export function MoneyCount({ value, style, sign, duration = 900 }: { value: number; style?: StyleProp<TextStyle>; sign?: boolean; duration?: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const from = shown;
    const to = value;
    if (from === to) return;
    const start = Date.now();
    let raf: number;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      setShown(from + (to - from) * e);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <Text style={[T.hero, style]}>{money(shown, { sign })}</Text>;
}

// ---------------------------------------------------------------- inputs

export const Field = forwardRef<TextInputInstance, TextInputProps & { label?: string; error?: string | null; hint?: string; right?: ReactNode; containerStyle?: StyleProp<ViewStyle> }>(
  function Field({ label, error, hint, right, containerStyle, style, onFocus, onBlur, ...rest }, ref) {
    const [focus, setFocus] = useState(false);
    return (
      <View style={[{ gap: 6 }, containerStyle]}>
        {label ? <Txt v="label">{label}</Txt> : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: C.card,
            borderRadius: R.lg,
            borderWidth: 1.5,
            borderColor: error ? C.coral : focus ? C.ink : C.line,
            paddingHorizontal: 16,
            minHeight: 56,
          }}
        >
          <TextInput
            ref={ref}
            placeholderTextColor={C.ink3}
            onFocus={(e) => {
              setFocus(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocus(false);
              onBlur?.(e);
            }}
            style={[{ flex: 1, fontFamily: F.body, fontSize: 16, color: C.ink, paddingVertical: 14, outlineStyle: 'none' } as any, style]}
            {...rest}
          />
          {right}
        </View>
        {error ? (
          <Animated.View entering={FadeIn.duration(180)}>
            <Txt v="bodySm" color="#B63A2E">
              {error}
            </Txt>
          </Animated.View>
        ) : hint ? (
          <Txt v="bodySm" color={C.ink3}>
            {hint}
          </Txt>
        ) : null}
      </View>
    );
  },
);

// ---------------------------------------------------------------- states

export function Skeleton({ h = 16, w = '100%', r = 8, style }: { h?: number; w?: number | `${number}%`; r?: number; style?: StyleProp<ViewStyle> }) {
  const o = useSharedValue(0.5);
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
  }, [o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ height: h, width: w, borderRadius: r, backgroundColor: C.paper2 }, a, style]} />;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={{ alignItems: 'center', padding: 24, gap: 12 }}>
      <Txt v="h3" center>
        That didn’t load
      </Txt>
      <Txt v="bodySm" center>
        {message}
      </Txt>
      {onRetry ? <Button title="Try again" variant="secondary" small onPress={onRetry} /> : null}
    </View>
  );
}

// ---------------------------------------------------------------- toast

type ToastT = { id: number; title: string; body?: string; tone?: 'good' | 'warn' | 'info' };
export const useToast = create<{ toast: ToastT | null; show: (t: Omit<ToastT, 'id'>) => void; hide: () => void }>((set) => ({
  toast: null,
  show: (t) => {
    const id = Date.now();
    set({ toast: { ...t, id } });
    setTimeout(() => set((s) => (s.toast?.id === id ? { toast: null } : s)), 3400);
  },
  hide: () => set({ toast: null }),
}));
export const toast = (t: Omit<ToastT, 'id'>) => useToast.getState().show(t);

export function ToastHost({ top }: { top: number }) {
  const t = useToast((s) => s.toast);
  const hide = useToast((s) => s.hide);
  if (!t) return null;
  const tone = t.tone ?? 'info';
  const dot = tone === 'good' ? C.mint : tone === 'warn' ? C.coral : C.sun;
  return (
    <Animated.View key={t.id} entering={FadeIn.duration(200)} exiting={FadeOut.duration(200)} style={[styles.toast, { top: top + 8 }]} pointerEvents="box-none">
      <Pressable onPress={hide} style={styles.toastInner} accessibilityRole="alert">
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: dot }}>
          <Nemo size={30} mood={tone === 'warn' ? 'concerned' : tone === 'good' ? 'happy' : 'neutral'} still shadow={false} interactive={false} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: C.inkInverse }}>{t.title}</Text>
          {t.body ? <Text style={{ fontFamily: F.body, fontSize: 13, color: 'rgba(255,253,248,0.72)', marginTop: 2 }}>{t.body}</Text> : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', left: 16, right: 16, zIndex: 1000, alignItems: 'center' },
  toastInner: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.night, paddingHorizontal: 18, paddingVertical: 14, borderRadius: R.lg, maxWidth: 520, width: '100%', ...shadow(3) },
});
