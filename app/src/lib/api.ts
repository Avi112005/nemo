import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { File as LocalFile } from 'expo-file-system';
import { create } from 'zustand';

// ---------------------------------------------------------------- base URL

function resolveBase() {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, '');
  if (Platform.OS === 'web') return `http://${typeof location !== 'undefined' ? location.hostname : 'localhost'}:8787`;
  // Dev on a phone: talk to the machine running Metro.
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:8787` : 'http://10.0.2.2:8787';
}
export const API_URL = resolveBase();

// ---------------------------------------------------------------- token storage

const KEY = 'nemo.session';
const store = {
  async get() {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
    return SecureStore.getItemAsync(KEY);
  },
  async set(v: string | null) {
    if (Platform.OS === 'web') {
      if (v) globalThis.localStorage?.setItem(KEY, v);
      else globalThis.localStorage?.removeItem(KEY);
      return;
    }
    if (v) await SecureStore.setItemAsync(KEY, v);
    else await SecureStore.deleteItemAsync(KEY);
  },
};

export type User = { id: string; email: string; name: string | null };

type AuthState = {
  ready: boolean;
  token: string | null;
  user: User | null;
  hydrate: () => Promise<void>;
  signIn: (token: string, user: User) => Promise<void>;
  signOut: () => Promise<void>;
};

export const useAuth = create<AuthState>((set) => ({
  ready: false,
  token: null,
  user: null,
  hydrate: async () => {
    try {
      const raw = await store.get();
      if (raw) {
        const s = JSON.parse(raw);
        set({ token: s.token, user: s.user, ready: true });
        return;
      }
    } catch {}
    set({ ready: true });
  },
  signIn: async (token, user) => {
    await store.set(JSON.stringify({ token, user }));
    set({ token, user });
  },
  signOut: async () => {
    await store.set(null);
    set({ token: null, user: null });
  },
}));

// ---------------------------------------------------------------- fetch

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public field?: string,
    public code?: string,
  ) {
    super(message);
  }
}

/** Tracks slow requests so the UI can say "waking up" instead of looking frozen (free hosting sleeps when idle). */
let inflightSlow = 0;
export const useNet = create<{ slow: boolean }>(() => ({ slow: false }));

/** Fire-and-forget ping on launch so a sleeping server starts waking while the splash plays. */
export function warmUp() {
  fetch(`${API_URL}/health`).catch(() => {});
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData; timeout?: number } = {}): Promise<T> {
  const token = useAuth.getState().token;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout ?? 75000);
  let markedSlow = false;
  const slowTimer = setTimeout(() => {
    markedSlow = true;
    inflightSlow++;
    useNet.setState({ slow: true });
  }, 4000);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
      headers: {
        // The server works out "today", the month and the greeting from the phone's clock.
        'X-UTC-Offset': String(-new Date().getTimezoneOffset()),
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
      signal: ctrl.signal,
    });
  } catch (e) {
    console.warn(`[api] ${path} failed`, e);
    throw new ApiError(
      // Expo's fetch doesn't name its abort error, so ask the signal whether we gave up waiting.
      ctrl.signal.aborted ? 'Nemo’s server is taking too long to answer. Check your connection and try again.' : "Can't reach Nemo right now. Check your internet connection.",
      0,
    );
  } finally {
    clearTimeout(timer);
    clearTimeout(slowTimer);
    if (markedSlow) {
      inflightSlow = Math.max(0, inflightSlow - 1);
      if (!inflightSlow) useNet.setState({ slow: false });
    }
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) {
    if (res.status === 401 && token) void useAuth.getState().signOut();
    throw new ApiError(data?.error ?? 'Something went wrong. Please try again.', res.status, data?.field, data?.code);
  }
  return data as T;
}

/** Upload a local file (native uri or web File) as multipart. */
export async function upload<T = any>(path: string, file: { uri: string; name: string; mimeType?: string | null; file?: File }, timeout = 90000) {
  const form = new FormData();
  if (Platform.OS === 'web' && file.file) form.append('file', file.file, file.name);
  else if (Platform.OS === 'web') {
    const blob = await (await fetch(file.uri)).blob();
    form.append('file', blob, file.name);
  } else {
    // Expo's fetch can't send React Native's `{ uri }` parts: it refuses them before anything
    // leaves the phone. It does take any part that can hand over its bytes.
    let bytes: Uint8Array;
    try {
      bytes = await new LocalFile(file.uri.startsWith('/') ? `file://${file.uri}` : file.uri).bytes();
    } catch (e) {
      console.warn('[upload] could not read', e);
      throw new ApiError('I couldn’t open that file on your phone. Try choosing it again.', 0, undefined, 'unreadable');
    }
    form.append('file', { name: file.name, type: file.mimeType ?? 'application/octet-stream', bytes: async () => bytes } as any);
  }
  return api<T>(path, { form, timeout });
}
