import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { CatIcon, PressScale } from './ui';
import { Perforation } from './Receipt';
import { dayLabel, money } from '@/lib/format';
import { C, F, cat } from '@/theme';

/** One transaction line. `receipt` swaps the hairline divider for a dashed perforation. */
export function TxRow({ t, first, receipt, hideDate }: { t: any; first?: boolean; receipt?: boolean; hideDate?: boolean }) {
  return (
    <View>
      {!first && receipt ? <Perforation /> : null}
      <PressScale
        onPress={() => router.push(`/tx/${t.id}`)}
        scaleTo={0.99}
        hapticKind={false}
        accessibilityLabel={`${t.description}, ${money(t.type === 'income' ? t.amount : -t.amount)}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: first || receipt ? 0 : 1, borderTopColor: C.lineSoft }}
      >
        <CatIcon category={t.category} size={38} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 14.5, color: C.ink }}>
            {t.description}
          </Text>
          <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.ink2, marginTop: 2 }}>{hideDate ? cat(t.category).label : `${dayLabel(t.date)} · ${cat(t.category).label}`}</Text>
        </View>
        <Text style={{ fontFamily: F.bold, fontSize: 15, color: t.type === 'income' ? C.mintDeep : C.ink, fontVariant: ['tabular-nums'] }}>{money(t.type === 'income' ? t.amount : -t.amount, { sign: true })}</Text>
      </PressScale>
    </View>
  );
}
