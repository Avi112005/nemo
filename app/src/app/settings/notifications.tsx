import { useEffect, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { BellRing } from 'lucide-react-native';
import { Screen } from '@/components/Screen';
import { Button, PressScale, Txt, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/queries';
import { DEFAULT_PREFS, NOTIF_TYPES, getPermission, notifyNow, scheduleReminders } from '@/lib/notifications';
import { haptic } from '@/lib/haptics';
import { C, F, R } from '@/theme';

export default function NotificationSettings() {
  const qc = useQueryClient();
  const me = useMe();
  const [prefs, setPrefs] = useState<Record<string, boolean>>(DEFAULT_PREFS);
  const [perm, setPerm] = useState<string>('undetermined');

  useEffect(() => {
    if (me.data?.profile.notifications) setPrefs({ ...DEFAULT_PREFS, ...me.data.profile.notifications });
  }, [me.data]);
  useEffect(() => {
    void getPermission().then(setPerm);
  }, []);

  const toggle = async (key: string) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    haptic('select');
    try {
      await api('/profile', { method: 'PATCH', body: { notifications: next } });
      await qc.invalidateQueries({ queryKey: ['me'] });
      await scheduleReminders(next, { name: me.data?.profile.name });
    } catch (e: any) {
      toast({ title: 'Couldn’t save', body: e.message, tone: 'warn' });
    }
  };

  const enable = async () => {
    const r = await getPermission(true);
    setPerm(r);
    if (r === 'granted') {
      await scheduleReminders(prefs, { name: me.data?.profile.name });
      toast({ title: 'Notifications on', body: 'Nemo will keep you posted.', tone: 'good' });
    } else if (r === 'denied' && Platform.OS !== 'web') void Linking.openSettings();
  };

  const test = async () => {
    const ok = await notifyNow('Hi from Nemo 👋', 'This is what a reminder looks like. Tap to open your plan.', '/plan');
    if (!ok) toast({ title: 'Notifications are off', body: perm === 'unsupported' ? 'Notifications work in the mobile app.' : 'Allow notifications first.', tone: 'warn' });
    else toast({ title: 'Test sent', body: 'Check your notification shade.', tone: 'good' });
  };

  return (
    <Screen title="Notifications" subtitle="Useful nudges only. Every reminder opens the right screen when you tap it.">
      {perm !== 'granted' ? (
        <View style={{ backgroundColor: perm === 'unsupported' ? C.paper2 : C.sunTint, borderRadius: R.lg, padding: 16, marginBottom: 16, gap: 10 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>{perm === 'unsupported' ? 'Available in the mobile app' : perm === 'denied' ? 'Notifications are blocked' : 'Notifications are off'}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 13.5, lineHeight: 19, color: C.ink2 }}>
            {perm === 'unsupported' ? 'The browser preview can’t schedule reminders, but your preferences are saved.' : perm === 'denied' ? 'Turn them on for Nemo in your phone’s settings.' : 'Allow notifications so reminders can reach you even when the app is closed.'}
          </Text>
          {perm !== 'unsupported' ? <Button title={perm === 'denied' ? 'Open settings' : 'Allow notifications'} small onPress={enable} /> : null}
        </View>
      ) : null}
      <View style={{ backgroundColor: C.card, borderRadius: R.xl, borderWidth: 1, borderColor: C.lineSoft, overflow: 'hidden' }}>
        {NOTIF_TYPES.map((n, i) => (
          <PressScale key={n.key} onPress={() => toggle(n.key)} hapticKind={false} scaleTo={0.99} accessibilityRole="switch" accessibilityState={{ checked: !!prefs[n.key] }} accessibilityLabel={n.title} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderTopWidth: i ? 1 : 0, borderTopColor: C.lineSoft }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.ink }}>{n.title}</Text>
              <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.ink2, marginTop: 3 }}>{n.body}</Text>
            </View>
            <View style={{ width: 48, height: 30, borderRadius: 15, backgroundColor: prefs[n.key] ? C.mintDeep : C.line, padding: 3, alignItems: prefs[n.key] ? 'flex-end' : 'flex-start' }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' }} />
            </View>
          </PressScale>
        ))}
      </View>
      <Button title="Send a test notification" variant="secondary" icon={<BellRing size={17} color={C.ink} />} onPress={test} style={{ marginTop: 18 }} />
      <Txt v="bodySm" color={C.ink3} style={{ marginTop: 12 }}>
        Budget reminders arrive on the 1st at 9 am, goal check-ins on Sundays at 6 pm, summaries on the 28th at 8 pm. Limit alerts arrive the moment a category crosses 80% or 100%.
      </Txt>
    </Screen>
  );
}
