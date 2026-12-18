import { useLocalSearchParams } from 'expo-router';
import { TxForm } from '@/components/TxForm';

export default function NewTx() {
  const { type } = useLocalSearchParams<{ type?: 'expense' | 'income' }>();
  return <TxForm presetType={type === 'income' ? 'income' : 'expense'} />;
}
