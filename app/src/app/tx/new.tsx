import { useLocalSearchParams } from 'expo-router';
import { TxForm } from '@/components/TxForm';

export default function NewTx() {
  const { type, amount, description, category } = useLocalSearchParams<{ type?: 'expense' | 'income'; amount?: string; description?: string; category?: string }>();
  const amt = Number(amount);
  return (
    <TxForm
      presetType={type === 'income' ? 'income' : 'expense'}
      preset={{ amount: Number.isFinite(amt) && amt > 0 ? amt : undefined, description: description || undefined, category: category || undefined }}
    />
  );
}
