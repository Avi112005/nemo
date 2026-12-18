import { useState, type ReactNode } from 'react';
import { Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { C, F } from '@/theme';

/** Dashed perforation line (SVG, so it renders identically on Android, iOS and web). */
export function Perforation({ color = C.line, inset = 16 }: { color?: string; inset?: number }) {
  const [w, setW] = useState(0);
  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ height: 2, marginHorizontal: inset }}>
      {w ? (
        <Svg width={w} height={2}>
          <Line x1={0} y1={1} x2={w} y2={1} stroke={color} strokeWidth={1.5} strokeDasharray="4 5" strokeLinecap="round" />
        </Svg>
      ) : null}
    </View>
  );
}

/** Torn zig-zag bottom edge. */
function Zigzag({ color }: { color: string }) {
  const [w, setW] = useState(0);
  const tooth = 12;
  let d = `M 0 0 L ${w} 0`;
  if (w) {
    d = `M 0 0 L 0 2`;
    for (let x = 0; x < w; x += tooth) d += ` L ${Math.min(x + tooth / 2, w)} 9 L ${Math.min(x + tooth, w)} 2`;
    d += ` L ${w} 0 Z`;
  }
  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ height: 10 }}>
      {w ? (
        <Svg width={w} height={10}>
          <Path d={d} fill={color} />
        </Svg>
      ) : null}
    </View>
  );
}

/**
 * Transactions shown as a paper receipt: small-caps header, dashed perforations
 * between rows, torn edge at the bottom. Money is literally on paper.
 */
export function Receipt({ title, right, children, style }: { title?: string; right?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ filter: 'drop-shadow(0px 3px 6px rgba(60,40,10,0.07))' } as any, style]}>
      <View style={{ backgroundColor: C.card, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: title ? 12 : 4, paddingBottom: 6, borderWidth: 1, borderBottomWidth: 0, borderColor: C.lineSoft }}>
        {title ? (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 10 }}>
              <Text style={{ fontFamily: F.bold, fontSize: 11, letterSpacing: 1.6, textTransform: 'uppercase', color: C.ink2 }}>{title}</Text>
              {right ? <Text style={{ fontFamily: F.bold, fontSize: 11, letterSpacing: 1, color: C.ink2, fontVariant: ['tabular-nums'] }}>{right}</Text> : null}
            </View>
            <Perforation />
          </>
        ) : null}
        {children}
      </View>
      <Zigzag color={C.card} />
    </View>
  );
}
