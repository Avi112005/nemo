import { ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessageCircle, Trash2 } from 'lucide-react-native';
import { Nemo } from '@/components/nemo/Nemo';
import { Button, ErrorState, IconButton, PressScale, Skeleton, Txt, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { useConversations } from '@/lib/queries';
import { timeAgo } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { C, F, R } from '@/theme';

export default function History() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const list = useConversations();

  const remove = async (id: string, title: string) => {
    if (!(await confirm('Delete this conversation?', `“${title}” will be removed. This can’t be undone.`))) return;
    haptic('warning');
    qc.setQueryData(['conversations'], (old: any[] = []) => old.filter((c) => c.id !== id));
    try {
      await api(`/conversations/${id}`, { method: 'DELETE' });
      toast({ title: 'Conversation deleted', tone: 'info' });
    } catch (e: any) {
      toast({ title: 'Couldn’t delete', body: e.message, tone: 'warn' });
      void list.refetch();
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <IconButton label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}>
          <ArrowLeft size={20} color={C.ink} />
        </IconButton>
        <Txt v="h2" style={{ flex: 1 }}>
          Conversations
        </Txt>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 110 }}>
        {list.isLoading ? (
          <View style={{ gap: 10 }}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} h={76} r={20} />
            ))}
          </View>
        ) : list.isError ? (
          <ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} />
        ) : !list.data?.length ? (
          <View style={{ alignItems: 'center', paddingTop: 60, gap: 8 }}>
            <Nemo size={130} mood="neutral" />
            <Txt v="h3" center>
              No conversations yet
            </Txt>
            <Txt v="bodySm" center>
              Ask me anything about your money — I’ll remember what we talked about.
            </Txt>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {list.data.map((c, i) => (
              <Animated.View key={c.id} entering={FadeInDown.delay(i * 40)} exiting={FadeOut} layout={LinearTransition}>
                <PressScale onPress={() => router.push(`/chat/${c.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: R.lg, padding: 14, borderWidth: 1, borderColor: C.lineSoft }}>
                  <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: C.mintWash, alignItems: 'center', justifyContent: 'center' }}>
                    <MessageCircle size={20} color={C.mintDeep} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>
                      {c.title}
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 13, color: C.ink2, marginTop: 2 }}>
                      {(c.last_message ?? '').replace(/\*\*/g, '')}
                    </Text>
                    <Text style={{ fontFamily: F.semi, fontSize: 11.5, color: C.ink3, marginTop: 4 }}>
                      {timeAgo(c.updated_at)} · {c.count} messages
                    </Text>
                  </View>
                  <IconButton label={`Delete ${c.title}`} tone="clear" onPress={() => remove(c.id, c.title)}>
                    <Trash2 size={18} color={C.ink3} />
                  </IconButton>
                </PressScale>
              </Animated.View>
            ))}
          </View>
        )}
      </ScrollView>
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 16 }}>
        <Button title="Start a new conversation" onPress={() => router.push('/chat/new')} />
      </View>
    </View>
  );
}
