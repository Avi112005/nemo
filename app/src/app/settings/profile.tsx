import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Screen } from '@/components/Screen';
import { ChipRow } from '@/components/OnboardingKit';
import { Button, Field, Txt, toast } from '@/components/ui';
import { api, ApiError, useAuth } from '@/lib/api';
import { invalidateMoney, useMe, type Language } from '@/lib/queries';
import { LANGUAGES, languageOf } from '@/lib/language';
import { AGE_RANGES, EMPLOYMENT } from '@/lib/onboarding';
import { CURRENCIES, setCurrency } from '@/lib/format';
import { haptic } from '@/lib/haptics';

export default function ProfileSettings() {
  const qc = useQueryClient();
  const me = useMe();
  const isDemo = useAuth((s) => s.isDemo);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [ageRange, setAge] = useState<string | undefined>();
  const [employment, setEmp] = useState<string | undefined>();
  const [occupation, setOcc] = useState('');
  const [currency, setCur] = useState('INR');
  const [language, setLanguage] = useState<Language>('auto');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!me.data) return;
    const p = me.data.profile;
    setName(p.name ?? me.data.user.name ?? '');
    setEmail(me.data.user.email);
    setAge(p.ageRange);
    setEmp(p.employment);
    setOcc(p.occupation ?? '');
    setCur(p.currency ?? 'INR');
    setLanguage(languageOf(p.language));
  }, [me.data]);

  const save = async () => {
    if (!name.trim()) return setErrors({ name: 'Name can’t be empty' });
    setSaving(true);
    setErrors({});
    try {
      if (!isDemo && email !== me.data?.user.email) await api('/me', { method: 'PATCH', body: { email } });
      await api('/profile', { method: 'PATCH', body: { name: name.trim(), ageRange, employment, occupation: occupation.trim() || null, currency, language } });
      setCurrency(currency);
      haptic('success');
      await invalidateMoney(qc);
      toast({ title: 'Profile saved', tone: 'good' });
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.field ? { [err.field]: err.message } : {});
      if (!err.field) toast({ title: 'Couldn’t save', body: err.message, tone: 'warn' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title="Profile" footer={<Button title="Save changes" onPress={save} loading={saving} />}>
      <View style={{ gap: 16 }}>
        <Field label="Name" value={name} onChangeText={setName} error={errors.name} autoCapitalize="words" />
        <Field label="Email" value={isDemo ? 'Sample account' : email} editable={!isDemo} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" error={errors.email} />
        <Field label="Occupation" placeholder="Optional" value={occupation} onChangeText={setOcc} />
        <View style={{ gap: 10 }}>
          <Txt v="label">Age range</Txt>
          <ChipRow options={AGE_RANGES.map((a) => ({ key: a, label: a }))} value={ageRange} onChange={setAge} />
        </View>
        <View style={{ gap: 10 }}>
          <Txt v="label">Work</Txt>
          <ChipRow options={EMPLOYMENT} value={employment} onChange={setEmp} />
        </View>
        <View style={{ gap: 10 }}>
          <Txt v="label">Nemo talks in</Txt>
          <ChipRow options={LANGUAGES.map((l) => ({ key: l.key, label: l.label }))} value={language} onChange={(v) => setLanguage(v as Language)} />
          <Txt v="bodySm">{LANGUAGES.find((l) => l.key === language)?.hint}</Txt>
        </View>
        <View style={{ gap: 10 }}>
          <Txt v="label">Currency</Txt>
          <ChipRow options={Object.entries(CURRENCIES).map(([k, v]) => ({ key: k, label: v.symbol.trim() === k ? k : `${v.symbol.trim()}  ${k}` }))} value={currency} onChange={setCur} />
        </View>
      </View>
    </Screen>
  );
}
