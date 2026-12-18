import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Screen } from '@/components/Screen';
import { Button, Field, Txt, toast } from '@/components/ui';
import { api, ApiError, useAuth } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { C } from '@/theme';

export default function Account() {
  const qc = useQueryClient();
  const { signOut, isDemo } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);

  const change = async () => {
    if (next.length < 8) return setErrors({ next: 'Use at least 8 characters' });
    setSaving(true);
    setErrors({});
    try {
      await api('/me/password', { body: { current, next } });
      haptic('success');
      setCurrent('');
      setNext('');
      toast({ title: 'Password updated', tone: 'good' });
    } catch (e) {
      const err = e as ApiError;
      setErrors({ [err.field ?? 'next']: err.message });
    } finally {
      setSaving(false);
    }
  };

  const del = async () => {
    if (!(await confirm('Delete your account?', 'This permanently deletes your profile, transactions, goals and conversations. It cannot be undone.', 'Delete forever'))) return;
    try {
      await api('/me', { method: 'DELETE' });
      haptic('warning');
      qc.clear();
      await signOut();
    } catch (e: any) {
      toast({ title: 'Couldn’t delete account', body: e.message, tone: 'warn' });
    }
  };

  return (
    <Screen title="Account">
      {!isDemo ? (
        <View style={{ gap: 14 }}>
          <Txt v="h3">Change password</Txt>
          <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry error={errors.current} autoComplete="current-password" />
          <Field label="New password" value={next} onChangeText={setNext} secureTextEntry error={errors.next} hint="At least 8 characters" autoComplete="new-password" />
          <Button title="Update password" onPress={change} loading={saving} disabled={!current || !next} />
        </View>
      ) : (
        <Txt v="body" color={C.ink2}>
          This is a sample account, so there’s no password to change.
        </Txt>
      )}
      <View style={{ marginTop: 36, gap: 10 }}>
        <Txt v="h3">Delete account</Txt>
        <Txt v="bodySm">Removes everything Nemo knows about you, permanently.</Txt>
        <Button title="Delete my account" variant="danger" onPress={del} />
      </View>
    </Screen>
  );
}
