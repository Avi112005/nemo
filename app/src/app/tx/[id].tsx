import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { TxForm } from '@/components/TxForm';
import { Sheet } from '@/components/Sheet';
import { ErrorState, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import type { Tx } from '@/lib/queries';

export default function EditTx() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tx = useQuery({ queryKey: ['tx-one', id], queryFn: () => api<Tx>(`/transactions/${id}`) });
  if (tx.data) return <TxForm existing={tx.data} />;
  return (
    <Sheet title="Transaction">
      {tx.isError ? <ErrorState message={(tx.error as Error).message} onRetry={() => tx.refetch()} /> : <View style={{ gap: 12 }}><Skeleton h={48} /><Skeleton h={120} /></View>}
    </Sheet>
  );
}
