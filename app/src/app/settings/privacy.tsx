import { Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Screen } from '@/components/Screen';
import { Button, Txt, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { C, F, R } from '@/theme';

const POINTS = [
  { t: 'What Nemo stores', b: 'Your profile answers, income, transactions you add or import, budgets, goals and your conversations with Nemo. Nothing else.' },
  { t: 'Bank statements', b: 'PDFs are read once to extract transactions and are not kept. Only the rows you approve are saved.' },
  { t: 'AI answers', b: 'To answer a question, Nemo shares a summary of your profile and the specific figures it looked up with the AI model. It is told never to invent numbers, and each answer shows which of your data it used.' },
  { t: 'Never sold', b: 'Your data is never sold or shared for advertising.' },
  { t: 'You’re in control', b: 'Delete conversations, statements or your whole account at any time. Deleting is permanent.' },
  { t: 'Not financial advice', b: 'Nemo helps you understand your money. It isn’t a licensed financial adviser and won’t recommend specific investments.' },
];

export default function Privacy() {
  const qc = useQueryClient();
  const clearChats = async () => {
    if (!(await confirm('Delete all conversations?', 'Every chat with Nemo will be permanently removed.', 'Delete all'))) return;
    try {
      await api('/conversations', { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: ['conversations'] });
      toast({ title: 'All conversations deleted', tone: 'info' });
    } catch (e: any) {
      toast({ title: 'Couldn’t delete', body: e.message, tone: 'warn' });
    }
  };
  return (
    <Screen title="Privacy & data" subtitle="Plain-language answers about your data.">
      <View style={{ gap: 10 }}>
        {POINTS.map((p) => (
          <View key={p.t} style={{ backgroundColor: C.card, borderRadius: R.lg, padding: 16, borderWidth: 1, borderColor: C.lineSoft }}>
            <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>{p.t}</Text>
            <Text style={{ fontFamily: F.body, fontSize: 13.5, lineHeight: 20, color: C.ink2, marginTop: 4 }}>{p.b}</Text>
          </View>
        ))}
      </View>
      <Txt v="label" style={{ marginTop: 24, marginBottom: 10 }}>
        Manage your data
      </Txt>
      <Button title="Delete all conversations" variant="danger" onPress={clearChats} />
    </Screen>
  );
}
