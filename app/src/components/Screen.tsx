import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { IconButton, Txt } from './ui';
import { C } from '@/theme';

/** Standard pushed screen: back button, title, scrolling body, optional sticky footer. */
export function Screen({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.paper }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16 }}>
        <IconButton label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/me'))}>
          <ArrowLeft size={20} color={C.ink} />
        </IconButton>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 40 }}>
        <Txt v="h1">{title}</Txt>
        {subtitle ? (
          <Txt v="body" color={C.ink2} style={{ marginTop: 6 }}>
            {subtitle}
          </Txt>
        ) : null}
        <View style={{ marginTop: 20 }}>{children}</View>
      </ScrollView>
      {footer ? <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 14 }}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}
