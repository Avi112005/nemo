import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View, type StyleProp, type TextInputInstance, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Check } from 'lucide-react-native';
import { Nemo, type NemoMood } from '@/components/nemo/Nemo';
import { PressScale, Txt } from '@/components/ui';
import { C, F, R, shadow } from '@/theme';
import { symbol, currency as curCurrency } from '@/lib/format';
import { haptic } from '@/lib/haptics';

/** Nemo asks the question — small character + a speech bubble that types itself out. */
export function NemoSays({ text, mood = 'happy', size = 78 }: { text: string; mood?: NemoMood; size?: number }) {
  const [shown, setShown] = useState('');
  useEffect(() => {
    setShown('');
    let i = 0;
    const id = setInterval(() => {
      i += 2;
      setShown(text.slice(0, i));
      if (i >= text.length) clearInterval(id);
    }, 16);
    return () => clearInterval(id);
  }, [text]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
      <Nemo size={size} mood={shown.length < text.length ? 'talking' : mood} speaking={shown.length < text.length} shadow={false} />
      <View style={{ flex: 1, backgroundColor: C.card, borderRadius: 20, borderBottomLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 11, marginBottom: size * 0.32, ...shadow(1) }}>
        <Text style={{ fontFamily: F.body, fontSize: 14.5, lineHeight: 20, color: C.ink }}>
          {shown}
          <Text style={{ color: 'transparent' }}>{text.slice(shown.length)}</Text>
        </Text>
      </View>
    </View>
  );
}

export function Question({ title, sub }: { title: string; sub?: string }) {
  return (
    <Animated.View entering={FadeInDown.duration(380)} style={{ marginTop: 22, marginBottom: 20 }}>
      <Txt v="h1" style={{ fontSize: 30, lineHeight: 36 }}>
        {title}
      </Txt>
      {sub ? (
        <Txt v="body" color={C.ink2} style={{ marginTop: 8 }}>
          {sub}
        </Txt>
      ) : null}
    </Animated.View>
  );
}

const group = (digits: string, c: string) => {
  if (!digits) return '';
  const [int, dec] = digits.split('.');
  let g: string;
  if (c === 'INR' && int.length > 3) g = `${int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${int.slice(-3)}`;
  else g = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dec !== undefined ? `${g}.${dec.slice(0, 2)}` : g;
};

/** Big, friendly amount entry with live grouping (₹1,25,000). */
export function AmountInput({
  value,
  onChange,
  placeholder = '0',
  autoFocus,
  size = 'lg',
  currency,
  style,
  accessibilityLabel,
}: {
  value?: number;
  onChange: (n: number | undefined) => void;
  placeholder?: string;
  autoFocus?: boolean;
  size?: 'lg' | 'md' | 'sm';
  currency?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const c = currency ?? curCurrency();
  const [text, setText] = useState(value != null ? String(value) : '');
  const ref = useRef<TextInputInstance>(null);
  useEffect(() => {
    const cur = text ? Number(text) : undefined;
    if (cur !== value) setText(value != null ? String(value) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const fs = size === 'lg' ? 46 : size === 'md' ? 28 : 18;
  return (
    <Pressable onPress={() => ref.current?.focus()} style={[{ flexDirection: 'row', alignItems: 'center', width: '100%', minWidth: 0 }, style]}>
      <Text style={{ fontFamily: size === 'sm' ? F.bold : F.display, fontSize: fs * 0.62, color: text ? C.ink : C.ink3, marginRight: 4, marginTop: size === 'lg' ? 6 : 0 }}>{symbol(c).trim()}</Text>
      <TextInput
        ref={ref}
        value={group(text, c)}
        autoFocus={autoFocus}
        onChangeText={(t) => {
          let raw = t.replace(/[^\d.]/g, '');
          const parts = raw.split('.');
          if (parts.length > 2) raw = `${parts[0]}.${parts.slice(1).join('')}`;
          if (raw.length > 12) return;
          setText(raw);
          onChange(raw ? Number(raw) : undefined);
        }}
        keyboardType="decimal-pad"
        placeholder={placeholder}
        placeholderTextColor={C.ink3}
        accessibilityLabel={accessibilityLabel ?? 'Amount'}
        style={{ flex: 1, minWidth: 0, width: '100%', fontFamily: size === 'sm' ? F.bold : F.display, fontSize: fs, color: C.ink, padding: 0, letterSpacing: size === 'lg' ? -1.5 : -0.4, fontVariant: ['tabular-nums'], outlineStyle: 'none' } as any}
      />
    </Pressable>
  );
}

/** Large tappable options (single or multi select). */
export function Choice({ label, emoji, selected, onPress, sub }: { label: string; emoji?: string; selected?: boolean; onPress: () => void; sub?: string }) {
  const s = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    s.value = withSpring(selected ? 1 : 0, { damping: 15, stiffness: 260 });
  }, [selected, s]);
  const tick = useAnimatedStyle(() => ({ transform: [{ scale: s.value }], opacity: s.value }));
  return (
    <PressScale
      onPress={onPress}
      hapticKind="select"
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!selected }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 15,
        borderRadius: R.lg,
        backgroundColor: selected ? C.mintWash : C.card,
        borderWidth: 1.5,
        borderColor: selected ? C.mintDeep : C.line,
      }}
    >
      {emoji ? <Text style={{ fontSize: 22 }}>{emoji}</Text> : null}
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.semi, fontSize: 15.5, color: C.ink }}>{label}</Text>
        {sub ? <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.ink2, marginTop: 2 }}>{sub}</Text> : null}
      </View>
      <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: selected ? C.mintDeep : C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? C.mintDeep : 'transparent' }}>
        <Animated.View style={tick}>
          <Check size={14} color="#fff" strokeWidth={3} />
        </Animated.View>
      </View>
    </PressScale>
  );
}

export function ChipRow({ options, value, onChange, multi }: { options: { key: string; label: string }[]; value?: string | string[]; onChange: (v: any) => void; multi?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const sel = multi ? (value as string[] | undefined)?.includes(o.key) : value === o.key;
        return (
          <PressScale
            key={o.key}
            hapticKind="select"
            onPress={() => {
              if (multi) {
                const arr = (value as string[]) ?? [];
                onChange(sel ? arr.filter((x) => x !== o.key) : [...arr, o.key]);
              } else onChange(o.key);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: !!sel }}
            style={{ paddingHorizontal: 16, height: 44, borderRadius: R.pill, justifyContent: 'center', backgroundColor: sel ? C.ink : C.card, borderWidth: 1.5, borderColor: sel ? C.ink : C.line }}
          >
            <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: sel ? C.inkInverse : C.ink }}>{o.label}</Text>
          </PressScale>
        );
      })}
    </View>
  );
}

/** Segmented progress across onboarding sections. */
export function SectionProgress({ total, current, fraction }: { total: number; current: number; fraction: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 5, flex: 1 }}>
      {Array.from({ length: total }).map((_, i) => (
        <Seg key={i} fill={i < current ? 1 : i === current ? fraction : 0} />
      ))}
    </View>
  );
}
function Seg({ fill }: { fill: number }) {
  const w = useSharedValue(fill);
  useEffect(() => {
    w.value = withTiming(fill, { duration: 450 });
  }, [fill, w]);
  const a = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: C.line, overflow: 'hidden' }}>
      <Animated.View style={[{ height: 5, borderRadius: 3, backgroundColor: C.mintDeep }, a]} />
    </View>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <Animated.View entering={FadeIn.delay(300)} style={{ flexDirection: 'row', gap: 10, backgroundColor: C.sunTint, borderRadius: R.md, padding: 12, marginTop: 16 }}>
      <Text style={{ fontSize: 15 }}>💡</Text>
      <Text style={{ flex: 1, fontFamily: F.body, fontSize: 13, lineHeight: 18, color: '#6B5214' }}>{children}</Text>
    </Animated.View>
  );
}

export const tapHaptic = () => haptic('select');
