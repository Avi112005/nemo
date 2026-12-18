import { ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, ChevronRight, FileText, LogOut, MessageCircle, ShieldCheck, SlidersHorizontal, UserRound, KeyRound, CalendarRange } from 'lucide-react-native';
import { PressScale, Skeleton, Txt } from '@/components/ui';
import { useAuth } from '@/lib/api';
import { useMe, useConversations, useSnapshot } from '@/lib/queries';
import { MemberCard } from '@/components/MemberCard';
import { confirm } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { C, F, R } from '@/theme';

export default function Me() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const me = useMe();
  const convs = useConversations();
  const { signOut, isDemo } = useAuth();
  const p = me.data?.profile;
  const snap = useSnapshot();
  const created = me.data?.user.created_at ? new Date(me.data.user.created_at) : null;
  const since = created ? created.toLocaleString('en-US', { month: 'short', year: 'numeric' }) : '';
  const days = created ? Math.max(1, Math.ceil((Date.now() - created.getTime()) / 86400000)) : 1;

  const logout = async () => {
    if (!(await confirm('Log out?', isDemo ? 'This sample account will be gone after you log out.' : 'You can log back in anytime — everything stays saved.', 'Log out', false))) return;
    haptic('light');
    qc.clear();
    await signOut();
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 18, paddingBottom: 140 }}>
      <Txt v="h1">You</Txt>
      {me.isLoading ? (
        <Skeleton h={110} r={24} style={{ marginTop: 16 }} />
      ) : (
        <Animated.View entering={FadeInDown.springify().damping(16)} style={{ marginTop: 16 }}>
          <MemberCard eyebrow={`NEMO MEMBER${since ? ` · SINCE ${since.toUpperCase()}` : ''}`} name={p?.name ?? me.data?.user.name ?? ''} line={isDemo ? 'Sample account' : me.data?.user.email}>
            <View style={{ flexDirection: 'row', gap: 18, marginTop: 18 }}>
              <Stat n={snap.data?.goals.length ?? 0} label="jars" />
              <Stat n={convs.data?.length ?? 0} label="chats" />
              <Stat n={days} label={days === 1 ? 'day' : 'days'} />
            </View>
          </MemberCard>
        </Animated.View>
      )}

      {isDemo ? (
        <PressScale onPress={async () => { qc.clear(); await signOut(); router.replace('/auth/sign-up'); }} style={{ marginTop: 12, backgroundColor: C.sunTint, borderRadius: R.lg, padding: 14 }}>
          <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: '#6B5214' }}>You’re exploring sample data</Text>
          <Text style={{ fontFamily: F.body, fontSize: 13, color: '#6B5214', marginTop: 2 }}>Create your own free account to start with your real numbers →</Text>
        </PressScale>
      ) : null}

      <Group title="Your details">
        <Row icon={<UserRound size={19} color={C.ink} />} title="Profile" sub="Name, email, age, work, currency" onPress={() => router.push('/settings/profile')} />
        <Row icon={<SlidersHorizontal size={19} color={C.ink} />} title="Financial information" sub="Income, spending plan, savings, goals" onPress={() => router.push('/onboarding')} />
        <Row icon={<FileText size={19} color={C.ink} />} title="Bank statements" sub="Upload or remove statements" onPress={() => router.push({ pathname: '/money', params: { tab: 'income' } })} last />
      </Group>
      <Group title="Nemo">
        <Row icon={<MessageCircle size={19} color={C.ink} />} title="Conversation history" sub={convs.data ? `${convs.data.length} conversation${convs.data.length === 1 ? '' : 's'}` : ' '} onPress={() => router.push('/chat')} />
        <Row icon={<CalendarRange size={19} color={C.ink} />} title="Monthly summary" sub="Your month in review" onPress={() => router.push('/summary')} />
        <Row icon={<Bell size={19} color={C.ink} />} title="Notifications" sub="Reminders, alerts and summaries" onPress={() => router.push('/settings/notifications')} last />
      </Group>
      <Group title="Account & privacy">
        <Row icon={<ShieldCheck size={19} color={C.ink} />} title="Privacy & data" sub="What we store and how to remove it" onPress={() => router.push('/settings/privacy')} />
        <Row icon={<KeyRound size={19} color={C.ink} />} title="Account" sub="Password and account deletion" onPress={() => router.push('/settings/account')} last />
      </Group>
      <PressScale onPress={logout} style={{ marginTop: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 54, borderRadius: R.pill, backgroundColor: C.card, borderWidth: 1.5, borderColor: C.line }}>
        <LogOut size={18} color="#B63A2E" />
        <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#B63A2E' }}>Log out</Text>
      </PressScale>
      <Txt v="bodySm" center color={C.ink3} style={{ marginTop: 18 }}>
        Nemo · v1.0 · Not a licensed financial adviser
      </Txt>
    </ScrollView>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 24 }}>
      <Txt v="eyebrow" style={{ marginBottom: 10, marginLeft: 4 }}>
        {title}
      </Txt>
      <View style={{ backgroundColor: C.card, borderRadius: R.xl, borderWidth: 1, borderColor: C.lineSoft, overflow: 'hidden' }}>{children}</View>
    </View>
  );
}

export function Row({ icon, title, sub, onPress, last, right }: { icon: React.ReactNode; title: string; sub?: string; onPress?: () => void; last?: boolean; right?: React.ReactNode }) {
  return (
    <PressScale onPress={onPress} scaleTo={0.985} accessibilityRole="button" accessibilityLabel={title} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: C.lineSoft }}>
      <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: C.paper2, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.semi, fontSize: 15, color: C.ink }}>{title}</Text>
        {sub ? <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.ink2, marginTop: 2 }}>{sub}</Text> : null}
      </View>
      {right ?? <ChevronRight size={18} color={C.ink3} />}
    </PressScale>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View>
      <Text style={{ fontFamily: F.display, fontSize: 22, color: C.ink, fontVariant: ['tabular-nums'] }}>{n}</Text>
      <Text style={{ fontFamily: F.semi, fontSize: 11.5, color: C.mintInk }}>{label}</Text>
    </View>
  );
}
