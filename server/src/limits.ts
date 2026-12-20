import { createHmac } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';
import { one, q } from './db.js';
import { llmEnabled } from './llm.js';

/**
 * Rate limits. Counters live in Postgres, so they survive restarts (the free host sleeps
 * when idle) and hold across instances. Each key is one row holding a single timestamp
 * (GCRA, i.e. a token bucket): `max` requests at once, refilled evenly over `per` seconds.
 * Nobody is ever locked out until midnight; capacity trickles back continuously.
 */
type Env = { Variables: { userId: string } };
export interface Rule {
  name: string;
  max: number;
  per: number; // seconds
}

const MIN = 60;
const DAY = 86_400;
const envInt = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export const RULES = {
  chat: { name: 'chat', max: 12, per: MIN },
  voice: { name: 'voice', max: 15, per: MIN },
  parse: { name: 'parse', max: 12, per: MIN },
  statement: { name: 'statement', max: 6, per: 10 * MIN },
  samplePdf: { name: 'sample-pdf', max: 20, per: 10 * MIN },
  // Generous per IP: offices and Indian mobile networks put many real people behind one address.
  signup: { name: 'signup', max: 20, per: 60 * MIN },
  loginIp: { name: 'login-ip', max: 60, per: 15 * MIN },
  loginEmail: { name: 'login-email', max: 10, per: 15 * MIN },
  password: { name: 'password', max: 10, per: 15 * MIN },
  // AI units: one per chat message, voice clip or parsed answer, and one per ~10k characters of statement.
  aiUser: { name: 'ai-user', max: envInt('AI_USER_DAILY', 60), per: DAY },
  aiAll: { name: 'ai-all', max: envInt('AI_DAILY', 500), per: DAY },
} satisfies Record<string, Rule>;

// Keys hold a digest, not the raw email or IP address.
const digest = (id: string) => createHmac('sha256', process.env.JWT_SECRET ?? 'local').update(id).digest('base64url').slice(0, 22);

/** Spends `cost` from a bucket. Returns 0 when allowed, else the seconds to wait. Atomic, so parallel requests can't slip through. */
export async function take(rule: Rule, id: string, cost = 1): Promise<number> {
  const key = `${rule.name}:${digest(id)}`;
  const step = (rule.per / rule.max) * cost;
  if (step > rule.per) return rule.per;
  const ok = await one(
    `insert into rate_limits as r (key, tat) values ($1, now() + $2::float8 * interval '1 second')
     on conflict (key) do update set tat = greatest(r.tat, now()) + $2::float8 * interval '1 second'
     where greatest(r.tat, now()) + $2::float8 * interval '1 second' <= now() + $3::float8 * interval '1 second'
     returning 1 as ok`,
    [key, step, rule.per],
  );
  if (ok) return 0;
  const row = await one<{ wait: number }>(`select extract(epoch from tat - now())::float8 + $2::float8 - $3::float8 as wait from rate_limits where key=$1`, [key, step, rule.per]);
  return Math.max(1, Math.ceil(row?.wait ?? 1));
}

/** Rows whose time has passed are full buckets, the same as having no row. */
export const sweepLimits = () => q('delete from rate_limits where tat < now()');

/**
 * The visitor's address. Render forwards whatever X-Forwarded-For the client made up, but
 * Cloudflare (in front of Render) sets CF-Connecting-IP itself and refuses requests that
 * try to send their own. Hosting somewhere without Cloudflare? Change this first.
 */
export function clientIp(c: Context): string {
  let ip = c.req.header('cf-connecting-ip');
  // Weaker, but without it every visitor would share the proxy's address and one limit.
  if (!ip && process.env.RENDER) ip = c.req.header('x-forwarded-for')?.split(',')[0].trim();
  if (!ip)
    try {
      ip = getConnInfo(c).remote.address;
    } catch {}
  if (!ip) return 'unknown';
  ip = ip.replace(/^::ffff:(?=\d+\.)/i, '');
  if (!ip.includes(':')) return ip;
  // One IPv6 customer owns a whole /64, so count that as one visitor.
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return `${full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

const inWords = (s: number) => (s < 60 ? `${s} second${s === 1 ? '' : 's'}` : s < 3600 ? `${Math.ceil(s / 60)} minute${s <= 60 ? '' : 's'}` : `${Math.ceil(s / 3600)} hour${s <= 3600 ? '' : 's'}`);

export function tooMany(c: Context, wait: number, what = 'That’s a lot of requests') {
  c.header('Retry-After', String(wait));
  return c.json({ error: `${what}. Try again in ${inWords(wait)}.`, code: 'rate_limited', retryAfter: wait }, 429);
}

/** Route middleware. `user` rules must come after auth. */
export const limit =
  (rule: Rule, by: 'user' | 'ip', what?: string): MiddlewareHandler<Env> =>
  async (c, next) => {
    const wait = await take(rule, by === 'user' ? c.get('userId') : clientIp(c));
    if (wait) return tooMany(c, wait, what);
    await next();
  };

/**
 * May this request spend AI units? Checks the person's daily share, then the whole app's
 * budget. When it says no, callers answer without the model instead of failing.
 */
export const aiGate =
  (c: Context<Env>) =>
  async (cost = 1) =>
    llmEnabled() && !(await take(RULES.aiUser, c.get('userId'), cost)) && !(await take(RULES.aiAll, 'app', cost));

/** Cheap in-memory guard in front of everything, so a flood is turned away before it reaches the database. */
export function floodGuard(maxPerMinute = 600): MiddlewareHandler {
  let hits = new Map<string, number>();
  let resetAt = 0;
  return async (c, next) => {
    const now = Date.now();
    if (now >= resetAt) {
      hits = new Map();
      resetAt = now + 60_000;
    }
    const ip = clientIp(c);
    const n = (hits.get(ip) ?? 0) + 1;
    hits.set(ip, n);
    if (n > maxPerMinute) return tooMany(c, Math.ceil((resetAt - now) / 1000));
    await next();
  };
}
