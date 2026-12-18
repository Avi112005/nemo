import { Text, View, type TextStyle } from 'react-native';
import { C, F } from '@/theme';

/** Tiny markdown: **bold** and "- " bullets. Enough for Nemo, nothing more. */
export function RichText({ text, style, color = C.ink }: { text: string; style?: TextStyle; color?: string }) {
  const lines = text.split('\n').filter((l, i, a) => l.trim() || (i > 0 && a[i - 1].trim()));
  const base: TextStyle = { fontFamily: F.body, fontSize: 15, lineHeight: 22, color, ...style };
  const inline = (s: string, k: string | number) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <Text key={`${k}-${i}`} style={{ fontFamily: F.bold }}>
          {part.slice(2, -2)}
        </Text>
      ) : (
        <Text key={`${k}-${i}`}>{part}</Text>
      ),
    );
  return (
    <View style={{ gap: 4 }}>
      {lines.map((l, i) => {
        const m = l.match(/^\s*[-•*]\s+(.*)$/);
        if (m)
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 8, paddingLeft: 2 }}>
              <Text style={[base, { color: C.mintDeep }]}>•</Text>
              <Text style={[base, { flex: 1 }]}>{inline(m[1], i)}</Text>
            </View>
          );
        if (!l.trim()) return <View key={i} style={{ height: 4 }} />;
        return (
          <Text key={i} style={base}>
            {inline(l, i)}
          </Text>
        );
      })}
    </View>
  );
}
