import type { QueryClient } from '@tanstack/react-query';
import { api } from './api';
import type { Language } from './queries';

/** Nemo's reply language. Auto mirrors whatever the user writes or says. */
export const LANGUAGES: { key: Language; label: string; short: string; hint: string }[] = [
  { key: 'auto', label: 'Match me', short: 'Auto', hint: 'Nemo replies in whatever you write or speak — English or Hinglish.' },
  { key: 'hinglish', label: 'Hinglish', short: 'हिं', hint: 'Nemo always replies in Hinglish, like a friend texting.' },
  { key: 'en', label: 'English', short: 'EN', hint: 'Nemo always replies in English.' },
];

export const languageOf = (l?: Language | null): Language => (l === 'en' || l === 'hinglish' ? l : 'auto');

export async function saveLanguage(qc: QueryClient, language: Language) {
  // Optimistic: the pill flips instantly, the server catches up.
  qc.setQueryData(['me'], (old: any) => (old ? { ...old, profile: { ...old.profile, language } } : old));
  await api('/profile', { method: 'PATCH', body: { language } });
}
