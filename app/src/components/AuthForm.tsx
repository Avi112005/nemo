import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View, type TextInputInstance } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react-native';
import { type NemoHandle, type NemoMood } from '@/components/nemo/Nemo';
import { MemberCard } from '@/components/MemberCard';
import { Button, Field, IconButton, Txt } from '@/components/ui';
import { api, ApiError, useAuth } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { C, F } from '@/theme';

const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

function strength(p: string) {
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
  if (/\d/.test(p) || /[^A-Za-z0-9]/.test(p)) s++;
  return Math.min(s, 3);
}

export function AuthForm({ mode }: { mode: 'signup' | 'login' }) {
  const insets = useSafeAreaInsets();
  const signIn = useAuth((s) => s.signIn);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(false);
  const [mood, setMood] = useState<NemoMood>('wave');
  const nemo = useRef<NemoHandle>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const passRef = useRef<TextInputInstance>(null);
  const isSignup = mode === 'signup';

  const validate = () => {
    const e: Record<string, string | null> = {};
    if (isSignup && !name.trim()) e.name = 'What should Nemo call you?';
    if (!emailOk(email)) e.email = 'Enter a valid email, like you@example.com';
    if (isSignup && password.length < 8) e.password = 'Use at least 8 characters';
    if (!isSignup && !password) e.password = 'Enter your password';
    setErrors(e);
    return !Object.values(e).some(Boolean);
  };

  const submit = async () => {
    if (!validate()) {
      haptic('error');
      setMood('concerned');
      nemo.current?.react('shake');
      return;
    }
    setLoading(true);
    setMood('thinking');
    try {
      const r = await api(isSignup ? '/auth/signup' : '/auth/login', { body: isSignup ? { name: name.trim(), email, password } : { email, password } });
      haptic('success');
      setMood('excited');
      await new Promise((res) => setTimeout(res, 450));
      await signIn(r.token, r.user);
      if (isSignup) router.replace('/onboarding');
    } catch (e) {
      const err = e as ApiError;
      haptic('error');
      setMood('concerned');
      nemo.current?.react('shake');
      setErrors(err.field ? { [err.field]: err.message } : { form: err.message });
    } finally {
      setLoading(false);
    }
  };

  const st = strength(password);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.paper }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, paddingHorizontal: 24, flexGrow: 1 }}>
        <IconButton label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
          <ArrowLeft size={20} color={C.ink} />
        </IconButton>

        <Animated.View entering={FadeInDown.duration(450).springify().damping(16)} style={{ marginTop: 16, transform: [{ rotate: '-1.2deg' }] }}>
          <MemberCard
            ref={nemo}
            mood={mood}
            eyebrow={isSignup ? 'NEMO MEMBER · JOINING TODAY' : 'NEMO MEMBER · WELCOME BACK'}
            name={isSignup ? name.trim() : email.split('@')[0]}
            placeholder={isSignup ? 'Your name' : 'Hello again'}
            line={email || (isSignup ? 'your@email.com' : undefined)}
            bump={isSignup ? name.trim().length > 0 : email.length > 0}
          />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(400)}>
          <Text style={{ fontFamily: F.display, fontSize: 28, letterSpacing: -0.6, color: C.ink, marginTop: 26 }}>{isSignup ? 'Let’s make your card' : 'Welcome back'}</Text>
          <Txt v="body" color={C.ink2} style={{ marginTop: 6 }}>
            {isSignup ? 'Free, private, about two minutes. No bank login needed.' : 'Good to see you again. Nemo kept everything just as you left it.'}
          </Txt>
        </Animated.View>

        <View style={{ gap: 16, marginTop: 22 }}>
          {isSignup && (
            <Field
              label="Your first name"
              placeholder="e.g. Priya"
              maxLength={60}
              value={name}
              onChangeText={(t) => {
                setName(t);
                setErrors((x) => ({ ...x, name: null }));
              }}
              onFocus={() => setMood('happy')}
              autoCapitalize="words"
              autoComplete="given-name"
              returnKeyType="next"
              onSubmitEditing={() => emailRef.current?.focus()}
              error={errors.name}
            />
          )}
          <Field
            ref={emailRef}
            label="Email"
            placeholder="you@example.com"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              setErrors((x) => ({ ...x, email: null, form: null }));
            }}
            onFocus={() => setMood('listening')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            returnKeyType="next"
            onSubmitEditing={() => passRef.current?.focus()}
            error={errors.email}
          />
          <Field
            ref={passRef}
            label="Password"
            placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              setErrors((x) => ({ ...x, password: null, form: null }));
            }}
            onFocus={() => setMood(show ? 'surprised' : 'sleepy')}
            onBlur={() => setMood('happy')}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            returnKeyType="go"
            onSubmitEditing={submit}
            error={errors.password}
            hint={!isSignup ? undefined : password ? ['Too short', 'Okay', 'Good', 'Strong'][st] : 'Nemo closes his eyes while you type this 🙈'}
            right={
              <Pressable onPress={() => { setShow((s) => !s); setMood(show ? 'sleepy' : 'surprised'); }} hitSlop={10} accessibilityLabel={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff size={20} color={C.ink2} /> : <Eye size={20} color={C.ink2} />}
              </Pressable>
            }
          />
          {isSignup && password.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 6, marginTop: -6 }}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < st ? [C.coral, C.sun, C.mint][st - 1] : C.line }} />
              ))}
            </View>
          )}
          {errors.form ? (
            <Animated.View entering={FadeInDown} style={{ backgroundColor: C.coralTint, borderRadius: 14, padding: 14 }}>
              <Text style={{ fontFamily: F.semi, color: '#9C3127', fontSize: 14 }}>{errors.form}</Text>
            </Animated.View>
          ) : null}
        </View>

        <View style={{ flex: 1, minHeight: 24 }} />
        <Button title={isSignup ? 'Create account' : 'Log in'} onPress={submit} loading={loading} style={{ marginTop: 24 }} />
        <Pressable onPress={() => router.replace(isSignup ? '/auth/sign-in' : '/auth/sign-up')} style={{ alignItems: 'center', paddingVertical: 16 }}>
          <Text style={{ fontFamily: F.body, fontSize: 14, color: C.ink2 }}>
            {isSignup ? 'Already have an account? ' : 'New to Nemo? '}
            <Text style={{ fontFamily: F.bold, color: C.mintInk }}>{isSignup ? 'Log in' : 'Create an account'}</Text>
          </Text>
        </Pressable>
        {isSignup && (
          <Txt v="bodySm" center color={C.ink3}>
            Your data stays yours. We never sell it, and you can delete everything anytime.
          </Txt>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
