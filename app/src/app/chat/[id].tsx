import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUp, ChevronRight, Ellipsis, History, Mic, Square, SquarePen, Volume2, VolumeX } from 'lucide-react-native';
import { Nemo, type NemoHandle, type NemoMood } from '@/components/nemo/Nemo';
import { ChatCard } from '@/components/ChatCards';
import { RichText } from '@/components/RichText';
import { Squiggle, Tape } from '@/components/Brand';
import { IconButton, PressScale, Skeleton, Txt, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { useConversation, useMe, useSnapshot, type ChatMessage, type Language } from '@/lib/queries';
import { LANGUAGES, languageOf, saveLanguage } from '@/lib/language';
import { haptic } from '@/lib/haptics';
import { speak, stopSpeaking, useVoiceInput } from '@/lib/voice';
import { C, F, R, shadow } from '@/theme';

const STARTERS = [
  'How much money do I have left this month?',
  'Where am I spending most of my money?',
  'How much should I save from my paycheck?',
  'Can I afford to spend more this month?',
  'How much am I spending on subscriptions?',
  'How can I reduce my monthly expenses?',
  'What are my biggest financial commitments?',
  'Am I spending more than I earn?',
];
const STARTER_TONES = [
  { bg: '#FFF3CF', tape: 'rgba(255,197,61,0.6)' },
  { bg: '#E3F7F1', tape: 'rgba(79,216,196,0.55)' },
  { bg: '#FFE9E4', tape: 'rgba(255,157,163,0.55)' },
];
const STARTER_EMOJI: Record<string, string> = {
  'How much money do I have left this month?': '🫙',
  'Where am I spending most of my money?': '🔍',
  'How much should I save from my paycheck?': '💰',
  'Can I afford to spend more this month?': '🛍️',
  'How much am I spending on subscriptions?': '🔁',
  'How can I reduce my monthly expenses?': '✂️',
  'What are my biggest financial commitments?': '🏠',
  'Am I spending more than I earn?': '⚖️',
};
/** Always offered, so people discover Nemo speaks Hinglish too. */
const HINGLISH_STARTER = 'Is mahine paisa kahan gaya?';
STARTER_EMOJI[HINGLISH_STARTER] = '🗣️';
const THINKING = ['Looking at your numbers…', 'Checking your transactions…', 'Doing the maths…', 'Almost there…'];

export default function ChatScreen() {
  const { id, q } = useLocalSearchParams<{ id: string; q?: string }>();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const me = useMe();
  const snap = useSnapshot();
  const [convId, setConvId] = useState<string | null>(id && id !== 'new' ? id : null);
  const conv = useConversation(convId ?? undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [voiceReplies, setVoiceReplies] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);
  const nemo = useRef<NemoHandle>(null);
  const v = useVoiceInput();
  const autoSent = useRef(false);

  useEffect(() => {
    if (conv.data && !messages.length) setMessages(conv.data.messages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.data]);

  useEffect(() => {
    if (q && !autoSent.current && (id === 'new' || !id)) {
      autoSent.current = true;
      void send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => () => {
    void stopSpeaking();
  }, []);

  const scrollEnd = () => setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 80);

  const send = async (text: string, viaVoice = false) => {
    const content = text.trim();
    if (!content || sending) return;
    haptic('light');
    stopSpeaking();
    setFailed(null);
    setInput('');
    const temp: ChatMessage = { id: `tmp-${Date.now()}`, role: 'user', content, created_at: new Date().toISOString() };
    setMessages((m) => [...m, temp]);
    setSending(true);
    scrollEnd();
    try {
      const r = await api<{ conversationId: string; userMessage: ChatMessage; reply: ChatMessage }>('/chat', { body: { conversationId: convId, content }, timeout: 60000 });
      setConvId(r.conversationId);
      setMessages((m) => [...m.filter((x) => x.id !== temp.id), r.userMessage, r.reply]);
      setFreshId(r.reply.id);
      const mood = r.reply.meta?.mood;
      haptic(mood === 'concerned' ? 'warning' : 'success');
      if (mood === 'proud' || mood === 'excited') nemo.current?.react('cheer');
      if (viaVoice || voiceReplies) readAloud(r.reply);
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      scrollEnd();
    } catch (e: any) {
      haptic('error');
      setFailed(content);
      setMessages((m) => m.filter((x) => x.id !== temp.id));
      setInput(content);
      toast({ title: 'Message not sent', body: e.message, tone: 'warn' });
    } finally {
      setSending(false);
    }
  };

  const readAloud = (m: ChatMessage) => {
    if (speakingId === m.id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    speak(m.content, { onStart: () => setSpeakingId(m.id), onDone: () => setSpeakingId((s) => (s === m.id ? null : s)) });
    setSpeakingId(m.id);
  };

  const onMic = async () => {
    if (v.state === 'listening') {
      haptic('medium');
      const text = await v.stop();
      if (text) void send(text, true);
      else if (v.error) toast({ title: 'Didn’t catch that', body: v.error ?? undefined, tone: 'warn' });
    } else {
      haptic('light');
      const ok = await v.start();
      if (!ok) toast({ title: 'Microphone unavailable', body: v.error ?? 'Allow microphone access to talk to Nemo.', tone: 'warn' });
    }
  };

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const headMood: NemoMood = v.state === 'listening' ? 'listening' : sending || v.state === 'transcribing' ? 'thinking' : speakingId ? 'talking' : ((lastAssistant?.meta?.mood as NemoMood) ?? 'happy');
  const name = me.data?.profile.name ?? '';
  const insightAsks = useMemo(() => (snap.data?.insights ?? []).filter((i) => i.ask).slice(0, 2).map((i) => i.ask!), [snap.data]);
  const starters = useMemo(() => {
    const list = [...new Set([...insightAsks, ...STARTERS])].slice(0, 5);
    list.splice(Math.min(2, list.length), 0, HINGLISH_STARTER);
    return list;
  }, [insightAsks]);
  const lang = languageOf(me.data?.profile.language);
  const cycleLang = () => {
    const order: Language[] = ['auto', 'hinglish', 'en'];
    const next = order[(order.indexOf(lang) + 1) % order.length];
    const l = LANGUAGES.find((x) => x.key === next)!;
    toast({ title: next === 'auto' ? 'Nemo will match your language' : `Nemo will reply in ${l.label}`, body: l.hint, tone: 'info' });
    void setLang(next);
  };
  const setLang = async (next: Language) => {
    if (next === lang) return;
    haptic('select');
    try {
      await saveLanguage(qc, next);
    } catch (e: any) {
      void qc.invalidateQueries({ queryKey: ['me'] });
      toast({ title: 'Couldn’t change language', body: e.message, tone: 'warn' });
    }
  };
  const toggleVoice = () => {
    setVoiceReplies((x) => !x);
    stopSpeaking();
    haptic('select');
  };
  const empty = !messages.length && !conv.isLoading;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.paper }}>
      {/* Header */}
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 14, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: empty ? 0 : 1, borderBottomColor: C.lineSoft, backgroundColor: C.paper }}>
        <IconButton label="Back" tone="clear" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}>
          <ArrowLeft size={20} color={C.ink} />
        </IconButton>
        {!empty ? <Nemo ref={nemo} size={40} mood={headMood} shadow={false} speaking={!!speakingId} /> : null}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 16, color: C.ink }}>
            {empty ? '' : (conv.data?.title ?? 'Nemo')}
          </Text>
          {!empty ? <Text numberOfLines={1} style={{ fontFamily: F.semi, fontSize: 11.5, color: sending ? C.mintDeep : C.ink3 }}>{sending ? 'thinking…' : v.state === 'listening' ? 'listening…' : 'your money companion'}</Text> : null}
        </View>
        {/* The empty screen has room for every control; a conversation needs it for its title. */}
        {empty ? (
          <>
            <PressScale onPress={cycleLang} hapticKind={false} accessibilityLabel={`Reply language: ${LANGUAGES.find((x) => x.key === lang)?.label}. Tap to change.`} style={{ height: 30, minWidth: 44, paddingHorizontal: 9, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: lang === 'hinglish' ? C.sunTint : lang === 'en' ? C.paper2 : C.mintWash, borderWidth: 1.5, borderColor: lang === 'hinglish' ? C.sun : lang === 'en' ? C.line : C.mint }}>
              <Text style={{ fontFamily: F.bold, fontSize: 12, color: lang === 'hinglish' ? '#6B5214' : lang === 'en' ? C.ink2 : C.mintInk }}>{LANGUAGES.find((x) => x.key === lang)?.short}</Text>
            </PressScale>
            <IconButton label={voiceReplies ? 'Turn off spoken replies' : 'Read replies aloud'} tone="clear" onPress={toggleVoice}>
              {voiceReplies ? <Volume2 size={19} color={C.mintDeep} /> : <VolumeX size={19} color={C.ink3} />}
            </IconButton>
            <IconButton label="Conversation history" tone="clear" onPress={() => router.push('/chat')}>
              <History size={19} color={C.ink} />
            </IconButton>
          </>
        ) : (
          <IconButton label="More: language, read aloud, history" tone="clear" onPress={() => setMenu(true)}>
            <Ellipsis size={20} color={C.ink} />
          </IconButton>
        )}
        <IconButton label="New conversation" tone="clear" onPress={() => router.replace('/chat/new')}>
          <SquarePen size={19} color={C.ink} />
        </IconButton>
      </View>

      <View style={{ flex: 1 }}>
      <Image source={require('../../../assets/images/dots.png')} resizeMode="repeat" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} />
      <ScrollView ref={scroller} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: 24, flexGrow: 1 }} keyboardShouldPersistTaps="handled" onContentSizeChange={() => !empty && scroller.current?.scrollToEnd({ animated: false })}>
        {conv.isLoading ? (
          <View style={{ gap: 12 }}>
            <Skeleton h={60} w="70%" r={18} style={{ alignSelf: 'flex-end' }} />
            <Skeleton h={120} r={18} />
          </View>
        ) : empty ? (
          <Animated.View entering={FadeIn.duration(400)} style={{ flex: 1, justifyContent: 'center' }}>
            <View style={{ alignItems: 'center' }}>
              <Nemo ref={nemo} size={150} mood={v.state === 'listening' ? 'listening' : 'wave'} level={v.level} />
              <Text style={{ fontFamily: F.display, fontSize: 32, letterSpacing: -0.8, color: C.ink, marginTop: 6 }}>{name ? `Hey ${name}!` : 'Hey there!'}</Text>
              <Squiggle width={110} style={{ marginTop: 2 }} />
              <Txt v="body" center color={C.ink2} style={{ marginTop: 10, paddingHorizontal: 18 }}>
                Ask me anything about your money — English ya Hinglish, dono chalega. I answer from your real numbers, and say so when I don’t know.
              </Txt>
            </View>
            <Text style={{ fontFamily: F.displayItalic, fontSize: 15, color: C.ink2, textAlign: 'center', marginTop: 22 }}>pick a note, or ask your own…</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14, marginTop: 16 }}>
              {starters.map((q, i) => {
                const tone = STARTER_TONES[i % STARTER_TONES.length];
                return (
                  <Animated.View key={q} entering={FadeInDown.delay(120 + i * 60).springify().damping(16)} style={{ width: '48%', transform: [{ rotate: `${[-1.6, 1.2, 0.9, -1.1, -0.7, 1.5][i % 6]}deg` }] }}>
                    <PressScale onPress={() => send(q)} style={{ minHeight: 96, backgroundColor: tone.bg, borderRadius: 6, borderBottomRightRadius: 18, padding: 12, paddingTop: 16, justifyContent: 'space-between', ...shadow(1) }}>
                      <Tape color={tone.tape} rotate={i % 2 ? 4 : -4} style={{ width: 44, height: 14, top: -7 }} />
                      <Text style={{ fontSize: 18 }}>{STARTER_EMOJI[q] ?? '💬'}</Text>
                      <Text style={{ fontFamily: F.semi, fontSize: 13.5, lineHeight: 18, color: C.ink, marginTop: 6 }}>{q}</Text>
                    </PressScale>
                  </Animated.View>
                );
              })}
            </View>
          </Animated.View>
        ) : (
          <View style={{ gap: 14 }}>
            {messages.map((m) =>
              m.role === 'user' ? (
                <Animated.View key={m.id} entering={FadeInUp.duration(220)} style={{ alignSelf: 'flex-end', maxWidth: '84%', backgroundColor: C.ink, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 15, paddingVertical: 11 }}>
                  <Text style={{ fontFamily: F.body, fontSize: 15, lineHeight: 21, color: '#fff' }}>{m.content}</Text>
                </Animated.View>
              ) : (
                <AssistantMessage
                  key={m.id}
                  m={m}
                  fresh={m.id === freshId}
                  isLast={m.id === lastAssistant?.id}
                  speaking={speakingId === m.id}
                  onSpeak={() => readAloud(m)}
                  onSuggest={(s) => send(s)}
                  onTyped={scrollEnd}
                />
              ),
            )}
            {sending ? <Thinking /> : null}
          </View>
        )}
      </ScrollView>
      </View>

      {/* Composer */}
      <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), backgroundColor: C.paper }}>
        {v.state === 'listening' || v.state === 'transcribing' ? (
          <Animated.View entering={FadeIn} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.night, borderRadius: 28, paddingLeft: 10, paddingRight: 6, height: 60 }}>
            <Nemo size={48} mood={v.state === 'listening' ? 'listening' : 'thinking'} level={v.level} shadow={false} interactive={false} />
            <Text style={{ flex: 1, fontFamily: F.semi, fontSize: 14.5, color: '#fff' }}>{v.state === 'listening' ? 'Listening… tap ■ when done' : 'Turning that into words…'}</Text>
            <PressScale onPress={onMic} disabled={v.state !== 'listening'} accessibilityLabel="Stop and send" style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.coral, alignItems: 'center', justifyContent: 'center' }}>
              <Square size={18} color="#fff" fill="#fff" />
            </PressScale>
          </Animated.View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, backgroundColor: C.card, borderRadius: 28, paddingLeft: 18, paddingRight: 6, paddingVertical: 6, borderWidth: 1.5, borderColor: C.line, ...shadow(1) }}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Ask Nemo anything…"
              placeholderTextColor={C.ink3}
              multiline
              maxLength={2000}
              onSubmitEditing={() => send(input)}
              blurOnSubmit={false}
              onKeyPress={(e: any) => {
                if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
                  e.preventDefault?.();
                  void send(input);
                }
              }}
              accessibilityLabel="Message Nemo"
              style={{ flex: 1, fontFamily: F.body, fontSize: 15.5, color: C.ink, maxHeight: 120, minHeight: 46, paddingTop: 12, paddingBottom: 12, outlineStyle: 'none' } as any}
            />
            {input.trim() ? (
              <PressScale onPress={() => send(input)} accessibilityLabel="Send" style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
                <ArrowUp size={21} color="#fff" strokeWidth={2.6} />
              </PressScale>
            ) : (
              <PressScale onPress={onMic} accessibilityLabel="Talk to Nemo" style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center' }}>
                <Mic size={21} color={C.mintInk} />
              </PressScale>
            )}
          </View>
        )}
        {failed ? (
          <Pressable onPress={() => send(failed)} style={{ alignSelf: 'center', marginTop: 6 }}>
            <Text style={{ fontFamily: F.semi, fontSize: 12.5, color: '#B63A2E' }}>Didn’t send — tap to retry</Text>
          </Pressable>
        ) : null}
      </View>
      {menu && !empty ? <ChatMenu top={insets.top + 52} lang={lang} onLang={setLang} voice={voiceReplies} onVoice={toggleVoice} onClose={() => setMenu(false)} /> : null}
    </KeyboardAvoidingView>
  );
}

/** How Nemo replies, plus past chats: everything that would otherwise squeeze the title. */
function ChatMenu({ top, lang, onLang, voice, onVoice, onClose }: { top: number; lang: Language; onLang: (l: Language) => void; voice: boolean; onVoice: () => void; onClose: () => void }) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 20 }]} accessibilityViewIsModal>
      <Animated.View entering={FadeIn.duration(140)} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(11,26,24,0.22)' }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" />
      </Animated.View>
      <Animated.View entering={FadeInUp.duration(200)} style={{ position: 'absolute', top, right: 14, width: 288, backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.lineSoft, ...shadow(3) }}>
        <View style={{ padding: 16 }}>
          <Text style={{ fontFamily: F.semi, fontSize: 14.5, color: C.ink }}>Nemo replies in</Text>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', backgroundColor: C.paper2, borderRadius: R.pill, padding: 3, marginTop: 10 }}>
            {LANGUAGES.map((l) => (
              <PressScale key={l.key} onPress={() => onLang(l.key)} hapticKind={false} accessibilityRole="radio" accessibilityState={{ checked: lang === l.key }} accessibilityLabel={l.label} style={{ flex: 1, height: 38, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: lang === l.key ? C.card : 'transparent' }}>
                <Text style={{ fontFamily: F.bold, fontSize: 13, color: lang === l.key ? C.ink : C.ink2 }}>{l.label}</Text>
              </PressScale>
            ))}
          </View>
          <Text style={{ fontFamily: F.body, fontSize: 12.5, lineHeight: 17, minHeight: 34, color: C.ink2, marginTop: 8 }}>{LANGUAGES.find((l) => l.key === lang)?.hint}</Text>
        </View>
        <PressScale onPress={onVoice} hapticKind={false} scaleTo={0.99} accessibilityRole="switch" accessibilityState={{ checked: voice }} accessibilityLabel="Read replies aloud" style={menuRow}>
          <Volume2 size={19} color={C.ink} />
          <Text style={menuText}>Read replies aloud</Text>
          <View style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: voice ? C.mintDeep : C.line, padding: 3, alignItems: voice ? 'flex-end' : 'flex-start' }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }} />
          </View>
        </PressScale>
        <PressScale
          onPress={() => {
            onClose();
            router.push('/chat');
          }}
          scaleTo={0.99}
          accessibilityRole="button"
          accessibilityLabel="Past conversations"
          style={menuRow}
        >
          <History size={19} color={C.ink} />
          <Text style={menuText}>Past conversations</Text>
          <ChevronRight size={18} color={C.ink3} />
        </PressScale>
      </Animated.View>
    </View>
  );
}
const menuRow = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingHorizontal: 16, height: 54, borderTopWidth: 1, borderTopColor: C.lineSoft };
const menuText = { flex: 1, fontFamily: F.semi, fontSize: 14.5, color: C.ink };

function AssistantMessage({ m, fresh, isLast, speaking, onSpeak, onSuggest, onTyped }: { m: ChatMessage; fresh: boolean; isLast: boolean; speaking: boolean; onSpeak: () => void; onSuggest: (s: string) => void; onTyped: () => void }) {
  // New replies type out quickly; history renders instantly.
  const [shown, setShown] = useState(fresh ? 0 : m.content.length);
  useEffect(() => {
    if (!fresh) return;
    const step = Math.max(3, Math.round(m.content.length / 60));
    const id = setInterval(() => {
      setShown((n) => {
        const next = Math.min(m.content.length, n + step);
        if (next >= m.content.length) {
          clearInterval(id);
          onTyped();
        }
        return next;
      });
    }, 16);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh]);
  const done = shown >= m.content.length;
  const meta = m.meta ?? {};
  return (
    <Animated.View entering={fresh ? FadeInUp.duration(260) : undefined} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <Nemo size={34} mood={(meta.mood as NemoMood) ?? 'happy'} shadow={false} still={!isLast} interactive={false} speaking={speaking} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, maxWidth: '92%' }}>
        <View style={{ backgroundColor: C.card, borderRadius: 20, borderTopLeftRadius: 6, paddingHorizontal: 15, paddingVertical: 12, borderWidth: 1, borderColor: C.lineSoft }}>
          <RichText text={m.content.slice(0, shown)} />
        </View>
        {done ? (
          <>
            {(meta.cards ?? []).map((c, i) => (
              <ChatCard key={i} card={c} messageId={m.id} />
            ))}
            <Animated.View entering={FadeIn.delay(150)} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {meta.grounded?.length ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: C.ink3, backgroundColor: 'rgba(255,255,255,0.6)' }}>
                  <Text style={{ fontSize: 11 }}>🧾</Text>
                  <Text style={{ fontFamily: F.semi, fontSize: 11.5, color: C.ink2 }}>Based on {meta.grounded.join(' · ')}</Text>
                </View>
              ) : null}
              <Pressable onPress={onSpeak} hitSlop={8} accessibilityLabel={speaking ? 'Stop reading' : 'Read aloud'} style={{ marginLeft: 'auto', padding: 4 }}>
                {speaking ? <VolumeX size={15} color={C.mintDeep} /> : <Volume2 size={15} color={C.ink3} />}
              </Pressable>
            </Animated.View>
            {isLast && meta.suggestions?.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                {meta.suggestions.map((s, i) => (
                  <Animated.View key={s} entering={FadeInDown.delay(250 + i * 70)}>
                    <PressScale onPress={() => onSuggest(s)} style={{ paddingHorizontal: 13, paddingVertical: 9, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.mintDeep, backgroundColor: C.mintWash }}>
                      <Text style={{ fontFamily: F.semi, fontSize: 13, color: C.mintInk }}>{s}</Text>
                    </PressScale>
                  </Animated.View>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      </View>
    </Animated.View>
  );
}

function Thinking() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((x) => (x + 1) % THINKING.length), 1400);
    return () => clearInterval(id);
  }, []);
  return (
    <Animated.View entering={FadeInUp.duration(220)} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <Nemo size={40} mood="thinking" shadow={false} interactive={false} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: 18, borderTopLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 11, borderWidth: 1, borderColor: C.lineSoft }}>
        <Dots />
        <Animated.Text key={i} entering={FadeIn} style={{ fontFamily: F.semi, fontSize: 13, color: C.ink2 }}>
          {THINKING[i]}
        </Animated.Text>
      </View>
    </Animated.View>
  );
}

function Dots() {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} delay={i * 160} />
      ))}
    </View>
  );
}
function Dot({ delay }: { delay: number }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(delay, withRepeat(withSequence(withTiming(-4, { duration: 260, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 260 })), -1));
  }, [y, delay]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.mintDeep }, a]} />;
}
