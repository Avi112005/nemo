/**
 * Groq (OpenAI-compatible) client. Kept dependency-free so the provider can be
 * swapped by changing LLM_BASE_URL / LLM_MODEL.
 */
const BASE = process.env.LLM_BASE_URL ?? 'https://api.groq.com/openai/v1';
const MODEL = process.env.LLM_MODEL ?? 'openai/gpt-oss-120b';
const FAST_MODEL = process.env.LLM_FAST_MODEL ?? 'openai/gpt-oss-20b';
const STT_MODEL = process.env.STT_MODEL ?? 'whisper-large-v3-turbo';

export const llmEnabled = () => Boolean(process.env.GROQ_API_KEY);

export interface ChatMsg {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
  name?: string;
}

export interface ToolDef {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One retry on rate limits (429) or provider hiccups (5xx), honouring
 * Retry-After up to 8s. On the retry, `onRetry` may swap the body (e.g. to the
 * fast model, which has its own quota).
 */
async function post(path: string, body: any, timeoutMs = 45000, onRetry?: (b: any) => any) {
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${BASE}${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (res.ok) return res.json();
      const text = (await res.text()).slice(0, 300);
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
        const wait = Math.min(8, Number(res.headers.get('retry-after')) || 2);
        console.warn(`[llm] ${res.status}, retrying in ${wait}s`);
        await sleep(wait * 1000);
        if (onRetry) body = onRetry(body);
        continue;
      }
      throw new Error(`LLM ${res.status}: ${text}`);
    } finally {
      clearTimeout(t);
    }
  }
}

export async function chat(opts: {
  messages: ChatMsg[];
  tools?: ToolDef[];
  fast?: boolean;
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
}) {
  const data: any = await post(
    '/chat/completions',
    {
      model: opts.fast ? FAST_MODEL : MODEL,
      messages: opts.messages,
      tools: opts.tools,
      tool_choice: opts.tools ? 'auto' : undefined,
      temperature: opts.temperature ?? 0.4,
      max_completion_tokens: opts.maxTokens ?? 1200,
      response_format: opts.json ? { type: 'json_object' } : undefined,
      reasoning_effort: 'low',
    },
    45000,
    // If the main model is rate-limited, the retry goes to the fast model's separate quota.
    (b) => ({ ...b, model: FAST_MODEL }),
  );
  return data.choices[0].message as ChatMsg;
}

export async function chatJson<T = any>(system: string, user: string, opts: { fast?: boolean; maxTokens?: number } = {}): Promise<T> {
  const msg = await chat({
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    json: true,
    fast: opts.fast,
    temperature: 0.1,
    maxTokens: opts.maxTokens ?? 4000,
  });
  return JSON.parse(msg.content ?? '{}');
}

/**
 * `en` pins English. `mixed` lets Whisper detect Hindi/Hinglish; the prompt
 * nudges it to write Hinglish in Roman script, which reads naturally in chat.
 */
export async function transcribe(audio: Blob, filename: string, mode: 'en' | 'mixed' = 'en') {
  const form = new FormData();
  form.append('file', audio, filename);
  form.append('model', STT_MODEL);
  form.append('response_format', 'json');
  if (mode === 'en') form.append('language', 'en');
  else form.append('prompt', 'Hi Nemo, how much did I spend this month? Is mahine maine khane pe kitna kharch kiya? Mera budget kitna bacha hai? Rent 20 hazaar hai.');
  const res = await fetch(`${BASE}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: form,
  });
  if (!res.ok) throw new Error(`STT ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data: any = await res.json();
  return String(data.text ?? '').trim();
}
