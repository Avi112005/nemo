import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import * as Speech from 'expo-speech';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { upload } from './api';

/**
 * Nemo's voice: slightly warm, a touch quicker than default. Numbers kept intact.
 * Devanagari is read by the Hindi voice; Roman-script Hinglish sounds most natural
 * in the Indian-English voice, which pronounces Hindi words the way people type them.
 */
export function speak(text: string, opts: { onStart?: () => void; onDone?: () => void } = {}) {
  Speech.stop();
  const clean = text.replace(/\*\*/g, '').replace(/[•\-]\s/g, '').replace(/\p{Extended_Pictographic}\uFE0F?/gu, '');
  const language = /[\u0900-\u097F]/.test(clean) ? 'hi-IN' : 'en-IN';
  Speech.speak(clean, { language, rate: Platform.OS === 'ios' ? 0.52 : 1.02, pitch: 1.08, onStart: opts.onStart, onDone: opts.onDone, onStopped: opts.onDone, onError: opts.onDone });
}
export const stopSpeaking = () => Speech.stop();

export type VoiceState = 'idle' | 'listening' | 'transcribing' | 'denied' | 'error';

/**
 * Tap-to-talk recorder. Exposes a 0..1 `level` shared value from live metering
 * so Nemo's body can breathe with the user's voice.
 */
export function useVoiceInput() {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const status = useAudioRecorderState(recorder, 80);
  const level = useSharedValue(0);
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string | null>(null);
  const startedAt = useRef(0);

  useEffect(() => {
    if (state !== 'listening') {
      level.value = withTiming(0, { duration: 200 });
      return;
    }
    const db = status.metering ?? -60;
    level.value = withTiming(Math.max(0, Math.min(1, (db + 55) / 50)), { duration: 90 });
  }, [status.metering, state, level]);

  const start = async () => {
    setError(null);
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setState('denied');
      setError('Nemo needs microphone access to hear you. You can allow it in Settings, or type instead.');
      return false;
    }
    try {
      Speech.stop();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      startedAt.current = Date.now();
      setState('listening');
      return true;
    } catch {
      setState('error');
      setError('Couldn’t start the microphone. Try again, or type instead.');
      return false;
    }
  };

  /** Stops and returns the transcript (or null on failure). */
  const stop = async (): Promise<string | null> => {
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    } catch {}
    const uri = recorder.uri;
    if (Date.now() - startedAt.current < 700 || !uri) {
      setState('error');
      setError('That was quick! Tap the mic, say your answer, then tap again.');
      return null;
    }
    setState('transcribing');
    try {
      const ext = uri.split('.').pop()?.split('?')[0] || 'm4a';
      const r = await upload<{ text: string }>('/voice/transcribe', { uri, name: `answer.${ext === 'blob' || uri.startsWith('blob:') ? 'webm' : ext}`, mimeType: Platform.OS === 'web' ? 'audio/webm' : 'audio/m4a' }, 45000);
      setState('idle');
      return r.text;
    } catch (e: any) {
      setState('error');
      setError(e.message ?? 'I didn’t catch that. Try again?');
      return null;
    }
  };

  const cancel = async () => {
    try {
      await recorder.stop();
    } catch {}
    setState('idle');
  };

  return { state, error, level, start, stop, cancel, setError, setState };
}
