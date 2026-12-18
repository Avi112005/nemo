import { useEffect, useId } from 'react';
import { View, Text } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { C, F, cat } from '@/theme';
import { moneyShort } from '@/lib/format';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Spending pace (Copilot-style): solid line = actual cumulative spend,
 * dotted = even budget pace, dashed tail = projection (an estimate).
 */
export function PaceChart({
  cumulative,
  daysInMonth,
  budget,
  projected,
  width,
  height = 96,
  dark = true,
}: {
  cumulative: number[];
  daysInMonth: number;
  budget: number | null;
  projected: number | null;
  width: number;
  height?: number;
  dark?: boolean;
}) {
  const fillId = `paceFill${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const progress = useSharedValue(0);
  const last = cumulative[cumulative.length - 1] ?? 0;
  const points = cumulative.length;
  useEffect(() => {
    progress.value = 0;
    progress.value = withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) });
  }, [points, last, progress]);

  const maxY = Math.max(budget ?? 0, projected ?? 0, last, 1) * 1.08;
  const pad = 6;
  const x = (d: number) => pad + ((d - 1) / Math.max(1, daysInMonth - 1)) * (width - pad * 2);
  const y = (v: number) => height - pad - (v / maxY) * (height - pad * 2);
  const pts = cumulative.map((v, i) => [x(i + 1), y(v)] as const);
  // smooth-ish step line
  const d = pts.length ? pts.map((p, i) => `${i ? 'L' : 'M'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') : '';
  const area = pts.length ? `${d} L ${pts[pts.length - 1][0]} ${height} L ${pts[0][0]} ${height} Z` : '';
  const end = pts[pts.length - 1];
  const totalLen = width * 1.6;

  const lineProps = useAnimatedProps(() => ({ strokeDashoffset: totalLen * (1 - progress.value) }));
  const dotProps = useAnimatedProps(() => ({ opacity: progress.value > 0.9 ? 1 : 0 }));

  const lineColor = dark ? C.mint : C.mintDeep;
  const guide = dark ? 'rgba(255,255,255,0.45)' : C.ink3;
  const over = budget != null && last > budget;

  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={lineColor} stopOpacity={0.32} />
          <Stop offset="1" stopColor={lineColor} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {budget ? (
        <>
          {/* budget ceiling */}
          <Line x1={pad} x2={width - pad} y1={y(budget)} y2={y(budget)} stroke={guide} strokeOpacity={0.35} strokeWidth={1} />
          {/* even pace */}
          <Line x1={x(1)} y1={y(0)} x2={x(daysInMonth)} y2={y(budget)} stroke={guide} strokeWidth={1.5} strokeDasharray="2 5" strokeLinecap="round" />
        </>
      ) : null}
      {projected && end ? <Line x1={end[0]} y1={end[1]} x2={x(daysInMonth)} y2={y(projected)} stroke={over || (budget && projected > budget) ? C.coral : lineColor} strokeOpacity={0.8} strokeWidth={2} strokeDasharray="6 5" /> : null}
      {area ? <Path d={area} fill={`url(#${fillId})`} /> : null}
      {d ? <AnimatedPath d={d} stroke={over ? C.coral : lineColor} strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={`${totalLen} ${totalLen}`} animatedProps={lineProps} /> : null}
      {end ? (
        <>
          <AnimatedCircle cx={end[0]} cy={end[1]} r={7} fill={over ? C.coral : lineColor} opacity={0.25} animatedProps={dotProps} />
          <AnimatedCircle cx={end[0]} cy={end[1]} r={4} fill={dark ? '#fff' : C.ink} animatedProps={dotProps} />
        </>
      ) : null}
    </Svg>
  );
}

/** One horizontal bar split by category — "where the money went" at a glance. */
export function StackedBar({ rows, total, height = 14 }: { rows: { category: string; actual: number }[]; total: number; height?: number }) {
  // At most five named segments; the rest fold into one neutral "Other" (dataviz rule: never cycle hues).
  const sorted = rows.filter((r) => r.actual > 0).sort((a, b) => b.actual - a.actual);
  const rest = sorted.slice(5).reduce((a, r) => a + r.actual, 0);
  const shown = [...sorted.slice(0, 5), ...(rest > 0 ? [{ category: 'other', actual: rest + (sorted.slice(0, 5).find((r) => r.category === 'other')?.actual ?? 0) }] : [])].filter((r, i, arr) => arr.findIndex((x) => x.category === r.category) === i);
  return (
    <View style={{ flexDirection: 'row', height, borderRadius: height, overflow: 'hidden', gap: 2, backgroundColor: C.paper2 }}>
      {shown.map((r) => (
        <Grow key={r.category} flex={total ? r.actual / total : 0} color={cat(r.category).color} />
      ))}
    </View>
  );
}
function Grow({ flex, color }: { flex: number; color: string }) {
  const f = useSharedValue(0);
  useEffect(() => {
    f.value = withTiming(flex, { duration: 800, easing: Easing.out(Easing.cubic) });
  }, [flex, f]);
  return <Animated.View style={[{ backgroundColor: color, height: '100%' }, { flex }]} />;
}

/** Progress ring for goals. */
export function Ring({ size = 64, stroke = 7, value, color = C.mintDeep, track = C.paper2, children }: { size?: number; stroke?: number; value: number; color?: string; track?: string; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(Math.min(1, Math.max(0, value)), { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [value, p]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - p.value) }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${circ} ${circ}`} animatedProps={props} />
      </Svg>
      {children}
    </View>
  );
}

/** Six-month bars for the monthly summary. */
export function MonthBars({ data, width, height = 120, highlight }: { data: { label: string; value: number }[]; width: number; height?: number; highlight?: number }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const bw = Math.min(56, (width - (data.length - 1) * 10) / data.length);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', gap: 10, height: height + 22 }}>
      {data.map((d, i) => (
        <View key={d.label} style={{ width: bw, alignItems: 'center', gap: 6 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 10.5, color: i === highlight ? C.ink : C.ink3 }}>{moneyShort(d.value)}</Text>
          <View style={{ width: '100%', height: Math.max(4, (d.value / max) * (height - 18)), borderRadius: 8, backgroundColor: i === highlight ? C.mintDeep : C.paper2 }} />
          <Text style={{ fontFamily: F.semi, fontSize: 11, color: C.ink2 }}>{d.label}</Text>
        </View>
      ))}
    </View>
  );
}
