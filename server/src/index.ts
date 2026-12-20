import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { serve } from '@hono/node-server';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { initDb, q, one } from './db.js';
import { computeSnapshot, loadUserData, localNow, fmt } from './finance.js';
import { askNemo, conversationMemoryLine, languagePref } from './nemo.js';
import { pauseImpact } from './pauses.js';
import { markDuplicates, readPdf, parseStatement, summarise, StatementError } from './statement.js';
import { parseSection } from './onboarding.js';
import { transcribe, llmEnabled, chat } from './llm.js';
import { generateSamplePdf } from './sample.js';
import { isValidCategory } from './categories.js';
import { clean, date, isUuid, likeLiteral, line, profilePatch, prose, txQuery } from './validate.js';
import { RULES, aiGate, floodGuard, limit, sweepLimits, take, tooMany } from './limits.js';

type Env = { Variables: { userId: string } };
const app = new Hono<Env>();
const SECRET = new TextEncoder().encode(process.env.JWT_SECRET ?? 'nemo-dev-secret-change-me');

app.use('*', cors());
// This is a JSON API: nothing it returns should ever run as a page. (The web preview calls it from another origin.)
app.use('*', secureHeaders({ contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] }, crossOriginResourcePolicy: false }));
app.use('*', floodGuard());
app.onError((err, c) => {
  if (err instanceof z.ZodError) return c.json({ error: 'Please check the highlighted fields.', issues: err.issues }, 400);
  if (err instanceof SyntaxError) return c.json({ error: 'That request wasn’t valid JSON.' }, 400);
  // Backstop: Postgres class 22 means a value it couldn't accept. That's bad input, not a server fault.
  if (String((err as { code?: unknown }).code ?? '').startsWith('22')) return c.json({ error: 'One of those values isn’t valid.' }, 400);
  console.error('[error]', err);
  return c.json({ error: 'Something went wrong on our side. Please try again.' }, 500);
});

/** The caller's wall clock, from the UTC offset the app sends with every request. */
const userNow = (c: Context<Env>) => {
  const h = c.req.header('x-utc-offset');
  const offset = Number(h);
  return h && Number.isFinite(offset) && Math.abs(offset) <= 14 * 60 ? localNow(offset) : localNow();
};

app.get('/health', (c) => c.json({ ok: true, ai: llmEnabled() }));

// ------------------------------------------------------------------ auth

async function issue(userId: string) {
  return new SignJWT({ sub: userId }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('60d').sign(SECRET);
}

const emailSchema = z.string().trim().toLowerCase().email().max(254);
const newPassword = z.string().min(8, 'Use at least 8 characters').max(200);

app.post('/auth/signup', limit(RULES.signup, 'ip', 'Too many new accounts from this network'), async (c) => {
  const body = z
    .object({ name: line(60), email: emailSchema, password: newPassword })
    .parse(await c.req.json());
  const exists = await one('select 1 from users where email=$1', [body.email]);
  if (exists) return c.json({ error: 'An account with this email already exists. Try logging in.', field: 'email' }, 409);
  const hash = await bcrypt.hash(body.password, 10);
  const [u] = await q<{ id: string }>('insert into users(email,password_hash,name) values($1,$2,$3) returning id', [body.email, hash, body.name]);
  await q('insert into profiles(user_id,data) values($1,$2)', [
    u.id,
    JSON.stringify({ name: body.name, currency: 'INR', onboarding: { completed: false, sections: {} }, notifications: { budget: true, goals: true, limits: true, summary: true, daily: false } }),
  ]);
  return c.json({ token: await issue(u.id), user: { id: u.id, email: body.email, name: body.name } });
});

app.post('/auth/login', limit(RULES.loginIp, 'ip', 'Too many login attempts'), async (c) => {
  const body = z.object({ email: emailSchema, password: z.string().min(1).max(200) }).parse(await c.req.json());
  // Per account too, so guessing one person's password from many addresses doesn't work either.
  const wait = await take(RULES.loginEmail, body.email);
  if (wait) return tooMany(c, wait, 'Too many login attempts for this account');
  const u = await one<{ id: string; password_hash: string; name: string; email: string }>('select * from users where email=$1', [body.email]);
  if (!u || !(await bcrypt.compare(body.password, u.password_hash)))
    return c.json({ error: "That email and password don't match. Check for typos and try again." }, 401);
  return c.json({ token: await issue(u.id), user: { id: u.id, email: u.email, name: u.name } });
});

const auth = async (c: Context<Env>, next: () => Promise<void>) => {
  const h = c.req.header('authorization');
  if (!h?.startsWith('Bearer ')) return c.json({ error: 'Please log in again.' }, 401);
  try {
    const { payload } = await jwtVerify(h.slice(7), SECRET);
    const exists = await one('select 1 from users where id=$1', [payload.sub]);
    if (!exists) return c.json({ error: 'Account not found.' }, 401);
    c.set('userId', String(payload.sub));
  } catch {
    return c.json({ error: 'Your session expired. Please log in again.' }, 401);
  }
  await next();
};
for (const p of ['/me', '/me/*', '/profile', '/onboarding/*', '/voice/*', '/incomes', '/incomes/*', '/transactions', '/transactions/*', '/budgets', '/budgets/*', '/goals', '/goals/*', '/snapshot', '/history', '/statements', '/statements/*', '/chat', '/conversations', '/conversations/*', '/nemo/*', '/pauses', '/pauses/*'])
  app.use(p, auth);

// An id that isn't a UUID can't belong to anything, so it never reaches the database.
for (const p of ['/incomes/:id', '/transactions/:id', '/goals/:id', '/pauses/:id/*', '/statements/:id/*', '/conversations/:id'])
  app.use(p, async (c, next) => {
    const id = c.req.param('id') ?? '';
    if (!isUuid(id) && !(p.startsWith('/statements') && id === 'sample')) return c.json({ error: 'Not found' }, 404);
    await next();
  });

// ------------------------------------------------------------------ account & profile

app.get('/me', async (c) => {
  const id = c.get('userId');
  const u = await one('select id,email,name,created_at from users where id=$1', [id]);
  const p = await one<{ data: any }>('select data from profiles where user_id=$1', [id]);
  return c.json({ user: u, profile: p?.data ?? {} });
});

app.patch('/me', async (c) => {
  const body = z.object({ name: line(60).optional(), email: emailSchema.optional() }).parse(await c.req.json());
  const id = c.get('userId');
  if (body.email) {
    const taken = await one('select 1 from users where email=$1 and id<>$2', [body.email, id]);
    if (taken) return c.json({ error: 'That email is already in use.', field: 'email' }, 409);
    await q('update users set email=$1 where id=$2', [body.email, id]);
  }
  if (body.name) {
    await q('update users set name=$1 where id=$2', [body.name, id]);
    await q(`update profiles set data = jsonb_set(data,'{name}',to_jsonb($1::text)) where user_id=$2`, [body.name, id]);
  }
  return c.json({ ok: true });
});

app.post('/me/password', limit(RULES.password, 'user', 'Too many password attempts'), async (c) => {
  const body = z.object({ current: z.string().max(200), next: newPassword }).parse(await c.req.json());
  const u = await one<{ password_hash: string }>('select password_hash from users where id=$1', [c.get('userId')]);
  if (!u || !(await bcrypt.compare(body.current, u.password_hash))) return c.json({ error: 'Current password is incorrect.', field: 'current' }, 400);
  await q('update users set password_hash=$1 where id=$2', [await bcrypt.hash(body.next, 10), c.get('userId')]);
  return c.json({ ok: true });
});

app.delete('/me', async (c) => {
  await q('delete from users where id=$1', [c.get('userId')]);
  return c.json({ ok: true });
});

app.get('/profile', async (c) => {
  const p = await one<{ data: any }>('select data from profiles where user_id=$1', [c.get('userId')]);
  return c.json(p?.data ?? {});
});

/** Deep-merge patch so onboarding can save one section at a time. */
app.patch('/profile', async (c) => {
  const patch = profilePatch.parse(await c.req.json());
  const id = c.get('userId');
  const cur = (await one<{ data: any }>('select data from profiles where user_id=$1', [id]))?.data ?? {};
  const merged = deepMerge(cur, patch);
  // Leaving a section early sends "partial". That must not reopen one the user already finished.
  for (const [key, status] of Object.entries(patch.onboarding?.sections ?? {}))
    if (status === 'partial' && cur.onboarding?.sections?.[key] === 'done') merged.onboarding.sections[key] = 'done';
  await q('insert into profiles(user_id,data,updated_at) values($1,$2,now()) on conflict (user_id) do update set data=$2, updated_at=now()', [id, JSON.stringify(merged)]);
  if (patch.name) await q('update users set name=$1 where id=$2', [patch.name, id]);
  return c.json(merged);
});

function deepMerge(a: any, b: any): any {
  if (Array.isArray(b) || typeof b !== 'object' || b === null) return b;
  const out = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? deepMerge(out[k], v) : v;
  return out;
}

// ------------------------------------------------------------------ onboarding & voice

app.post('/onboarding/parse', limit(RULES.parse, 'user', 'You’re going faster than I can listen'), async (c) => {
  const body = z.object({ section: z.enum(['personal', 'income', 'expenses', 'savings', 'goals']), transcript: prose(4000) }).parse(await c.req.json());
  const p = await one<{ data: any }>('select data from profiles where user_id=$1', [c.get('userId')]);
  try {
    return c.json({ values: await parseSection(body.section, body.transcript, p?.data?.currency, await aiGate(c)()) });
  } catch (e) {
    console.error(e);
    return c.json({ error: "I couldn't make sense of that. Try again, or switch to typing." }, 422);
  }
});

/** About five minutes at the app's recording quality. Transcription is billed by length. */
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

app.post('/voice/transcribe', limit(RULES.voice, 'user', 'You’re going faster than I can listen'), async (c) => {
  if (!llmEnabled()) return c.json({ error: 'Voice needs the AI service, which is not configured on this server.' }, 503);
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) return c.json({ error: 'No audio received.' }, 400);
  if (file.size < 1200) return c.json({ error: "I didn't catch that — hold the mic a little longer." }, 422);
  if (file.size > MAX_AUDIO_BYTES) return c.json({ error: 'That recording is too long. Keep it under five minutes, or type instead.' }, 413);
  if (!(await aiGate(c)())) return c.json({ error: 'I’ve done all the listening I can for now. You can still type to me.', code: 'ai_budget' }, 429);
  try {
    // Hinglish/auto users get language detection; English-only users stay pinned to English.
    const p = await one<{ data: any }>('select data from profiles where user_id=$1', [c.get('userId')]);
    const text = await transcribe(file, file.name || 'audio.m4a', languagePref(p?.data ?? {}) === 'en' ? 'en' : 'mixed');
    if (!text) return c.json({ error: "I didn't catch that. Try again a bit closer to the mic." }, 422);
    return c.json({ text });
  } catch (e) {
    console.error(e);
    return c.json({ error: 'Voice transcription failed. Please try again or type instead.' }, 502);
  }
});

// ------------------------------------------------------------------ incomes

const incomeSchema = z.object({
  label: line(60),
  source: z.enum(['salary', 'freelance', 'business', 'investment', 'gift', 'other_income']),
  amount: z.number().positive().max(1e10),
  frequency: z.enum(['weekly', 'biweekly', 'monthly', 'quarterly', 'annually', 'irregular']),
  is_primary: z.boolean().optional(),
});

app.get('/incomes', async (c) => c.json(await q('select * from incomes where user_id=$1 order by is_primary desc, created_at', [c.get('userId')])));
app.post('/incomes', async (c) => {
  const b = incomeSchema.parse(await c.req.json());
  const id = c.get('userId');
  if (b.is_primary) await q('update incomes set is_primary=false where user_id=$1', [id]);
  const [row] = await q('insert into incomes(user_id,label,source,amount,frequency,is_primary) values($1,$2,$3,$4,$5,$6) returning *', [id, b.label, b.source, b.amount, b.frequency, b.is_primary ?? false]);
  return c.json(row);
});
/**
 * Replace every income in one statement, so a dropped connection or a failed insert
 * leaves the old list in place instead of an empty one.
 */
app.put('/incomes', async (c) => {
  const list = z.array(incomeSchema).max(50).parse(await c.req.json());
  const primary = list.findIndex((i) => i.is_primary);
  const rows = await q(
    `with gone as (delete from incomes where user_id=$1)
     insert into incomes(user_id,label,source,amount,frequency,is_primary,created_at)
     select $1, x->>'label', x->>'source', (x->>'amount')::float8, x->>'frequency', (x->>'is_primary')::boolean, now() + n * interval '1 millisecond'
     from jsonb_array_elements($2::jsonb) with ordinality as t(x, n)
     returning *`,
    [c.get('userId'), JSON.stringify(list.map((i, n) => ({ ...i, is_primary: n === primary })))],
  );
  return c.json(rows);
});
app.patch('/incomes/:id', async (c) => {
  const b = incomeSchema.partial().parse(await c.req.json());
  const id = c.get('userId');
  if (b.is_primary) await q('update incomes set is_primary=false where user_id=$1', [id]);
  const [row] = await q(
    `update incomes set label=coalesce($3,label), source=coalesce($4,source), amount=coalesce($5,amount), frequency=coalesce($6,frequency), is_primary=coalesce($7,is_primary)
     where id=$1 and user_id=$2 returning *`,
    [c.req.param('id'), id, b.label, b.source, b.amount, b.frequency, b.is_primary],
  );
  return row ? c.json(row) : c.json({ error: 'Not found' }, 404);
});
app.delete('/incomes/:id', async (c) => {
  await q('delete from incomes where id=$1 and user_id=$2', [c.req.param('id'), c.get('userId')]);
  return c.json({ ok: true });
});

// ------------------------------------------------------------------ transactions

const txSchema = z.object({
  date,
  description: line(120),
  amount: z.number().positive().max(1e10),
  type: z.enum(['income', 'expense']),
  category: z.string().max(40),
});

app.get('/transactions', async (c) => {
  // Blank filters mean "no filter".
  const { month, category, type, q: search, limit } = txQuery.parse(Object.fromEntries(Object.entries(c.req.query()).filter(([, v]) => v?.trim())));
  const where = ['user_id=$1'];
  const params: unknown[] = [c.get('userId')];
  if (month) {
    params.push(month);
    where.push(`to_char(date,'YYYY-MM')=$${params.length}`);
  }
  if (category) {
    params.push(category);
    where.push(`category=$${params.length}`);
  }
  if (type) {
    params.push(type);
    where.push(`type=$${params.length}`);
  }
  if (search) {
    params.push(`%${likeLiteral(search)}%`);
    where.push(`description ilike $${params.length}`);
  }
  params.push(limit);
  const rows = await q(
    `select id,to_char(date,'YYYY-MM-DD') as date,description,amount,type,category,source,created_at from transactions
     where ${where.join(' and ')} order by date desc, created_at desc limit $${params.length}`,
    params,
  );
  return c.json(rows);
});

app.get('/transactions/:id', async (c) => {
  const row = await one(
    `select id,to_char(date,'YYYY-MM-DD') as date,description,amount,type,category,source from transactions where id=$1 and user_id=$2`,
    [c.req.param('id'), c.get('userId')],
  );
  return row ? c.json(row) : c.json({ error: 'That transaction no longer exists.' }, 404);
});

app.post('/transactions', async (c) => {
  const b = txSchema.parse(await c.req.json());
  if (!isValidCategory(b.category, b.type)) return c.json({ error: 'Pick a category.', field: 'category' }, 400);
  const [row] = await q(
    `insert into transactions(user_id,date,description,amount,type,category,source) values($1,$2,$3,$4,$5,$6,'manual')
     returning id,to_char(date,'YYYY-MM-DD') as date,description,amount,type,category,source`,
    [c.get('userId'), b.date, b.description, b.amount, b.type, b.category],
  );
  return c.json(row);
});

app.patch('/transactions/:id', async (c) => {
  const b = txSchema.partial().parse(await c.req.json());
  if (b.category !== undefined || b.type !== undefined) {
    const cur = await one<{ type: 'income' | 'expense'; category: string }>('select type, category from transactions where id=$1 and user_id=$2', [c.req.param('id'), c.get('userId')]);
    if (cur && !isValidCategory(b.category ?? cur.category, b.type ?? cur.type)) return c.json({ error: 'Pick a category.', field: 'category' }, 400);
  }
  const [row] = await q(
    `update transactions set date=coalesce($3::date,date), description=coalesce($4,description), amount=coalesce($5,amount), type=coalesce($6,type), category=coalesce($7,category)
     where id=$1 and user_id=$2 returning id,to_char(date,'YYYY-MM-DD') as date,description,amount,type,category,source`,
    [c.req.param('id'), c.get('userId'), b.date, b.description, b.amount, b.type, b.category],
  );
  return row ? c.json(row) : c.json({ error: 'Not found' }, 404);
});

app.delete('/transactions/:id', async (c) => {
  await q('delete from transactions where id=$1 and user_id=$2', [c.req.param('id'), c.get('userId')]);
  return c.json({ ok: true });
});

// ------------------------------------------------------------------ budgets & goals

app.get('/budgets', async (c) => c.json(await q('select category, monthly_limit from budgets where user_id=$1', [c.get('userId')])));
app.put('/budgets', async (c) => {
  const b = z.object({ category: z.string().max(40), monthly_limit: z.number().positive().max(1e10) }).parse(await c.req.json());
  if (!isValidCategory(b.category, 'expense')) return c.json({ error: 'Unknown category' }, 400);
  await q('insert into budgets(user_id,category,monthly_limit) values($1,$2,$3) on conflict (user_id,category) do update set monthly_limit=$3', [c.get('userId'), b.category, b.monthly_limit]);
  return c.json({ ok: true });
});
app.delete('/budgets/:category', async (c) => {
  await q('delete from budgets where user_id=$1 and category=$2', [c.get('userId'), c.req.param('category')]);
  return c.json({ ok: true });
});

const goalSchema = z.object({
  name: line(60),
  emoji: line(16).optional(),
  target: z.number().positive().max(1e11),
  saved: z.number().min(0).max(1e11).optional(),
  monthly_contribution: z.number().min(0).max(1e11).nullable().optional(),
  deadline: date.nullable().optional(),
});
const goalCols = `id,name,emoji,target,saved,monthly_contribution,to_char(deadline,'YYYY-MM-DD') as deadline,completed_at,created_at`;
app.get('/goals', async (c) => c.json(await q(`select ${goalCols} from goals where user_id=$1 order by created_at`, [c.get('userId')])));
app.post('/goals', async (c) => {
  const b = goalSchema.parse(await c.req.json());
  const [row] = await q(
    `insert into goals(user_id,name,emoji,target,saved,monthly_contribution,deadline) values($1,$2,$3,$4,$5,$6,$7) returning ${goalCols}`,
    [c.get('userId'), b.name, b.emoji ?? '🎯', b.target, b.saved ?? 0, b.monthly_contribution ?? null, b.deadline ?? null],
  );
  return c.json(row);
});
app.patch('/goals/:id', async (c) => {
  const { add, ...b } = goalSchema.partial().extend({ add: z.number().min(-1e11).max(1e11).default(0) }).parse(await c.req.json());
  const [row] = await q<any>(
    `update goals set name=coalesce($3,name), emoji=coalesce($4,emoji), target=coalesce($5,target), saved=greatest(0, coalesce($6,saved) + $7),
       monthly_contribution=coalesce($8,monthly_contribution), deadline=coalesce($9::date,deadline)
     where id=$1 and user_id=$2 returning ${goalCols}`,
    [c.req.param('id'), c.get('userId'), b.name, b.emoji, b.target, b.saved, add, b.monthly_contribution, b.deadline],
  );
  if (!row) return c.json({ error: 'Not found' }, 404);
  // Mark completion once; the app celebrates when `justCompleted` is true.
  let justCompleted = false;
  if (row.saved >= row.target && !row.completed_at) {
    await q('update goals set completed_at=now() where id=$1', [row.id]);
    justCompleted = true;
  } else if (row.saved < row.target && row.completed_at) {
    await q('update goals set completed_at=null where id=$1', [row.id]);
  }
  return c.json({ ...row, justCompleted });
});
app.delete('/goals/:id', async (c) => {
  await q('delete from goals where id=$1 and user_id=$2', [c.req.param('id'), c.get('userId')]);
  return c.json({ ok: true });
});

// ------------------------------------------------------------------ sleep on it

const pauseCols = `id,item,amount,goal_id,message_id,remind_at,status,decided_at,created_at,outcome`;
/** Waiting pauses get live maths; decided ones show what actually happened. */
const withImpact = (r: any, data: Awaited<ReturnType<typeof loadUserData>>, today: Date) => {
  const { outcome, ...rest } = r;
  return { ...rest, impact: r.status !== 'waiting' && outcome ? outcome : pauseImpact(data, r.amount, r.goal_id, today) };
};

/** Paused purchases, each with live "what skipping it does for your goal" maths. */
app.get('/pauses', async (c) => {
  const id = c.get('userId');
  const [rows, data] = await Promise.all([
    q<any>(`select ${pauseCols} from pauses where user_id=$1 and (status='waiting' or decided_at > now() - interval '30 days') order by (status='waiting') desc, remind_at`, [id]),
    loadUserData(id),
  ]);
  return c.json(rows.map((r) => withImpact(r, data, userNow(c))));
});

app.get('/pauses/:id', async (c) => {
  const id = c.get('userId');
  const row = await one<any>(`select ${pauseCols} from pauses where id=$1 and user_id=$2`, [c.req.param('id'), id]);
  if (!row) return c.json({ error: 'This reminder no longer exists.' }, 404);
  return c.json(withImpact(row, await loadUserData(id), userNow(c)));
});

app.post('/pauses', async (c) => {
  const id = c.get('userId');
  const b = z
    .object({
      item: line(60),
      amount: z.number().positive().max(1e9),
      remindAt: z.string().datetime({ offset: true }),
      messageId: z.string().uuid().nullable().optional(),
    })
    .parse(await c.req.json());
  const at = new Date(b.remindAt);
  if (at.getTime() < Date.now() + 10_000 || at.getTime() > Date.now() + 31 * 864e5) return c.json({ error: 'Pick a reminder time within the next month.' }, 400);
  if (b.messageId) {
    const dupe = await one<any>(`select ${pauseCols} from pauses where user_id=$1 and message_id=$2 and status='waiting'`, [id, b.messageId]);
    if (dupe) return c.json(withImpact(dupe, await loadUserData(id), userNow(c)));
  }
  const data = await loadUserData(id);
  const impact = pauseImpact(data, b.amount, null, userNow(c));
  const [row] = await q<any>(`insert into pauses(user_id,item,amount,goal_id,message_id,remind_at) values($1,$2,$3,$4,$5,$6) returning ${pauseCols}`, [
    id,
    b.item,
    b.amount,
    impact.goal?.id ?? null,
    b.messageId ?? null,
    at.toISOString(),
  ]);
  return c.json(withImpact(row, data, userNow(c)));
});

/** Decide: skip it (the money goes to the goal) or buy it after all. */
app.post('/pauses/:id/decide', async (c) => {
  const id = c.get('userId');
  const { decision } = z.object({ decision: z.enum(['skip', 'buy']) }).parse(await c.req.json());
  const row = await one<any>(`select ${pauseCols} from pauses where id=$1 and user_id=$2`, [c.req.param('id'), id]);
  if (!row) return c.json({ error: 'This reminder no longer exists.' }, 404);
  if (row.status !== 'waiting') return c.json({ error: `You already decided — you ${row.status === 'skipped' ? 'skipped' : 'bought'} it.` }, 409);
  const data = await loadUserData(id);
  const impact = pauseImpact(data, row.amount, row.goal_id, userNow(c));
  let goal: any = null;
  let justCompleted = false;
  if (decision === 'skip' && impact.goal) {
    [goal] = await q<any>(`update goals set saved = saved + $3 where id=$1 and user_id=$2 returning id,name,emoji,target,saved,completed_at`, [impact.goal.id, id, row.amount]);
    if (goal && goal.saved >= goal.target && !goal.completed_at) {
      await q('update goals set completed_at=now() where id=$1', [goal.id]);
      justCompleted = true;
    }
  }
  // Freeze what happened: days-closer from before the top-up, the jar's level after it.
  const outcome = { ...impact, goal: impact.goal ? { ...impact.goal, saved: goal?.saved ?? impact.goal.saved } : null };
  const [updated] = await q<any>(`update pauses set status=$3, decided_at=now(), goal_id=coalesce($4, goal_id), outcome=$5 where id=$1 and user_id=$2 returning ${pauseCols}`, [
    row.id,
    id,
    decision === 'skip' ? 'skipped' : 'bought',
    impact.goal?.id ?? null,
    JSON.stringify(outcome),
  ]);
  return c.json({ pause: withImpact(updated, data, userNow(c)), goal, justCompleted });
});

app.delete('/pauses/:id', async (c) => {
  await q('delete from pauses where id=$1 and user_id=$2', [c.req.param('id'), c.get('userId')]);
  return c.json({ ok: true });
});

// ------------------------------------------------------------------ snapshot

app.get('/snapshot', async (c) => {
  const data = await loadUserData(c.get('userId'));
  return c.json(computeSnapshot(data, c.req.query('month') || undefined, userNow(c)));
});

/** Income and spending per month, for the monthly summary chart. */
app.get('/history', async (c) => {
  const rows = await q<{ month: string; income: number; spent: number }>(
    `select to_char(date,'YYYY-MM') as month,
            sum(case when type='income' then amount else 0 end)::float as income,
            sum(case when type='expense' then amount else 0 end)::float as spent
     from transactions where user_id=$1 and date > now() - interval '190 days'
     group by 1 order by 1`,
    [c.get('userId')],
  );
  return c.json(rows);
});

/** Contextual line + mood for Nemo on the home screen. Deterministic and instant. */
app.get('/nemo/home', async (c) => {
  const data = await loadUserData(c.get('userId'));
  const now = userNow(c);
  const s = computeSnapshot(data, undefined, now);
  const name = data.profile.name ?? 'there';
  const cur = s.currency;
  const hour = now.getUTCHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  let mood = 'happy';
  let line = 'Ask me anything about your money.';
  const over = s.spent.byCategory.find((x) => x.budget && x.actual > x.budget);
  const nearGoal = data.goals.find((g) => !g.completed_at && g.saved / g.target >= 0.75);
  if (!s.txCount && !s.income.stated) {
    mood = 'thinking';
    line = 'Add an expense or upload a statement and I’ll start spotting patterns.';
  } else if (s.leftThisMonth != null && s.leftThisMonth < 0) {
    mood = 'concerned';
    line = `You’ve spent ${fmt(-s.leftThisMonth, cur)} more than came in. Want a plan to catch up?`;
  } else if (s.budget.left != null && s.budget.left < 0 && s.budget.total) {
    mood = 'concerned';
    line = `You’re ${fmt(-s.budget.left, cur)} over your ${s.isCurrentMonth ? 'monthly' : s.monthLabel.split(' ')[0]} budget. Want to see where it slipped?`;
  } else if (over) {
    mood = 'concerned';
    line = `${over.label} went ${fmt(over.actual - (over.budget ?? 0), cur)} over budget. Let’s look at it together?`;
  } else if (nearGoal) {
    mood = 'proud';
    line = `${nearGoal.emoji} ${nearGoal.name} is ${Math.round((nearGoal.saved / nearGoal.target) * 100)}% there. So close!`;
  } else if (s.budget.dailyAllowance) {
    line = `You can spend about ${fmt(s.budget.dailyAllowance, cur)} a day and stay on budget.`;
  }
  return c.json({ greeting: `${hello}, ${name}`, mood, line });
});

// ------------------------------------------------------------------ statements

async function processStatement(c: Context<Env>, buf: Uint8Array, name: string) {
  const id = c.get('userId');
  try {
    const pdf = await readPdf(buf);
    const parsed = await parseStatement(pdf.pages, aiGate(c));
    // Same statement again, or one that overlaps another: leave out rows we already have.
    const existing = await q<{ date: string; amount: number; type: string }>(
      `select to_char(date,'YYYY-MM-DD') as date, amount, type from transactions where user_id=$1 and date between $2 and $3`,
      [id, parsed.periodStart, parsed.periodEnd],
    );
    parsed.transactions = markDuplicates(parsed.transactions, existing);
    const summary = summarise(parsed.transactions);
    const [row] = await q<{ id: string }>(
      `insert into statements(user_id,filename,pages,status,bank,period_start,period_end,summary) values($1,$2,$3,'review',$4,$5,$6,$7) returning id`,
      [id, name, pdf.totalPages, parsed.bank, parsed.periodStart, parsed.periodEnd, JSON.stringify({ ...summary, balanceCheck: parsed.balanceCheck, method: parsed.method })],
    );
    return c.json({ id: row.id, filename: name, pages: pdf.totalPages, size: buf.byteLength, preview: pdf.preview, parsed, summary });
  } catch (e) {
    const err = e instanceof StatementError ? e : null;
    await q(`insert into statements(user_id,filename,status,error) values($1,$2,'failed',$3)`, [id, name, err?.code ?? 'error']);
    if (err) return c.json({ error: err.message, code: err.code }, 422);
    console.error(e);
    return c.json({ error: 'We hit a problem reading this statement. Please try again.', code: 'error' }, 500);
  }
}

/** The app's uploads arrive with the file name URL-encoded ("My%20statement.pdf"). */
const decodeName = (name: string) => {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
};

const statementLimit = limit(RULES.statement, 'user', 'That’s a lot of statements at once');
app.post('/statements', statementLimit, async (c) => {
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) return c.json({ error: 'No file received. Please choose a PDF.', code: 'no_file' }, 400);
  return processStatement(c, new Uint8Array(await file.arrayBuffer()), clean(decodeName(file.name)).trim().slice(-120) || 'statement.pdf');
});

const lastMonth = (c: Context<Env>) => {
  const d = userNow(c);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
};

/** Try statement import without your own PDF: processes the bundled sample. */
app.post('/statements/sample', statementLimit, async (c) => processStatement(c, new Uint8Array(await generateSamplePdf(lastMonth(c))), 'Harbor-Bank-sample-statement.pdf'));

/** Public download of the sample, for testing the real upload path on a phone. */
app.get('/sample-statement.pdf', limit(RULES.samplePdf, 'ip'), async (c) => {
  const pdf = await generateSamplePdf(lastMonth(c));
  return c.body(new Uint8Array(pdf), 200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="Harbor-Bank-sample-statement.pdf"' });
});

app.get('/statements', async (c) =>
  c.json(await q(`select id,filename,pages,status,bank,to_char(period_start,'YYYY-MM-DD') as period_start,to_char(period_end,'YYYY-MM-DD') as period_end,summary,error,created_at from statements where user_id=$1 order by created_at desc`, [c.get('userId')])),
);

app.post('/statements/:id/confirm', async (c) => {
  const id = c.get('userId');
  const sid = c.req.param('id');
  const body = z
    .object({
      transactions: z.array(txSchema.extend({ include: z.boolean().optional() })).max(2000),
      salary: z.object({ amount: z.number().positive().max(1e10), label: line(80).transform((s) => s.slice(0, 60)) }).nullable().optional(),
    })
    .parse(await c.req.json());
  const st = await one('select id from statements where id=$1 and user_id=$2', [sid, id]);
  if (!st) return c.json({ error: 'Statement not found' }, 404);
  const rows = body.transactions.filter((t) => t.include !== false);
  // Confirming twice replaces this upload's rows. A second upload of the same file is caught by markDuplicates.
  await q('delete from transactions where statement_id=$1', [sid]);
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const vals: unknown[] = [];
    const ph = chunk.map((t, j) => {
      vals.push(id, t.date, t.description, t.amount, t.type, isValidCategory(t.category, t.type) ? t.category : t.type === 'income' ? 'other_income' : 'other', sid);
      const b = j * 7;
      return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},'statement',$${b + 7})`;
    });
    if (ph.length) await q(`insert into transactions(user_id,date,description,amount,type,category,source,statement_id) values ${ph.join(',')}`, vals);
  }
  if (body.salary) {
    const has = await one('select 1 from incomes where user_id=$1 and source=$2', [id, 'salary']);
    if (!has) await q(`insert into incomes(user_id,label,source,amount,frequency,is_primary) values($1,$2,'salary',$3,'monthly',true)`, [id, body.salary.label, body.salary.amount]);
  }
  await q(`update statements set status='imported', summary = coalesce(summary,'{}'::jsonb) || $2 where id=$1`, [sid, JSON.stringify(summarise(rows.map((r) => ({ ...r, include: true }))))]);
  return c.json({ ok: true, imported: rows.length });
});

app.delete('/statements/:id', async (c) => {
  const sid = c.req.param('id');
  const id = c.get('userId');
  await q('delete from transactions where statement_id=$1 and user_id=$2', [sid, id]);
  await q('delete from statements where id=$1 and user_id=$2', [sid, id]);
  return c.json({ ok: true });
});

// ------------------------------------------------------------------ conversations

app.get('/conversations', async (c) =>
  c.json(
    await q(
      `select c.id, c.title, c.updated_at, (select content from messages m where m.conversation_id=c.id order by created_at desc limit 1) as last_message,
       (select count(*)::int from messages m where m.conversation_id=c.id) as count
       from conversations c where user_id=$1 order by updated_at desc`,
      [c.get('userId')],
    ),
  ),
);

app.get('/conversations/:id', async (c) => {
  const conv = await one('select id,title,updated_at from conversations where id=$1 and user_id=$2', [c.req.param('id'), c.get('userId')]);
  if (!conv) return c.json({ error: 'Conversation not found' }, 404);
  const messages = await q('select id,role,content,meta,created_at from messages where conversation_id=$1 order by created_at', [c.req.param('id')]);
  return c.json({ ...conv, messages });
});

app.delete('/conversations/:id', async (c) => {
  await q('delete from conversations where id=$1 and user_id=$2', [c.req.param('id'), c.get('userId')]);
  return c.json({ ok: true });
});
app.delete('/conversations', async (c) => {
  await q('delete from conversations where user_id=$1', [c.get('userId')]);
  return c.json({ ok: true });
});

app.post('/chat', limit(RULES.chat, 'user', 'You’re quicker than me! Give me a moment'), async (c) => {
  const id = c.get('userId');
  const body = z.object({ conversationId: z.string().uuid().nullable().optional(), content: prose(2000) }).parse(await c.req.json());
  let convId = body.conversationId ?? null;
  if (convId) {
    const ok = await one('select 1 from conversations where id=$1 and user_id=$2', [convId, id]);
    if (!ok) return c.json({ error: 'Conversation not found' }, 404);
  } else {
    const [row] = await q<{ id: string }>('insert into conversations(user_id,title) values($1,$2) returning id', [id, titleFrom(body.content)]);
    convId = row.id;
  }
  const [userMsg] = await q('insert into messages(conversation_id,role,content) values($1,$2,$3) returning id,role,content,meta,created_at', [convId, 'user', body.content]);
  const history = await q<{ role: 'user' | 'assistant'; content: string }>('select role,content from messages where conversation_id=$1 order by created_at', [convId]);
  const memory = (await q<{ summary: string }>(`select summary from conversations where user_id=$1 and id<>$2 and summary is not null order by updated_at desc limit 4`, [id, convId])).map((r) => r.summary);
  const data = await loadUserData(id);
  const useAi = await aiGate(c)();
  const reply = await askNemo(data, history, memory, userNow(c), useAi);
  const meta = { mood: reply.mood, cards: reply.cards, suggestions: reply.suggestions, grounded: reply.grounded, lang: reply.lang };
  const [asst] = await q('insert into messages(conversation_id,role,content,meta) values($1,$2,$3,$4) returning id,role,content,meta,created_at', [convId, 'assistant', reply.text, JSON.stringify(meta)]);
  const conv = await one<{ title: string }>('select title from conversations where id=$1', [convId]);
  await q('update conversations set updated_at=now(), summary=$2 where id=$1', [convId, conversationMemoryLine(conv?.title ?? '', body.content, reply.text)]);
  // Nicer AI title after the first exchange, without blocking the response.
  if (history.length <= 1 && useAi) void aiTitle(convId, body.content);
  return c.json({ conversationId: convId, userMessage: userMsg, reply: asst });
});

function titleFrom(s: string) {
  const t = s.replace(/\s+/g, ' ').trim().replace(/[?.!]+$/, '');
  return t.length > 42 ? `${t.slice(0, 40).trim()}…` : t;
}
async function aiTitle(convId: string, first: string) {
  try {
    const m = await chat({
      messages: [
        { role: 'system', content: 'Write a 2-5 word title for a personal finance chat that starts with this message. No quotes, no punctuation at the end. Sentence case.' },
        { role: 'user', content: first },
      ],
      fast: true,
      maxTokens: 60,
    });
    const title = clean(m.content ?? '').replace(/["“”]/g, '').trim().slice(0, 48);
    if (title) await q('update conversations set title=$2 where id=$1', [convId, title]);
  } catch {}
}

// ------------------------------------------------------------------ boot

await initDb();
const sweep = () => void sweepLimits().catch((e) => console.error('[limits]', e));
sweep();
setInterval(sweep, 6 * 3_600_000).unref();
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => console.log(`[nemo] api on :${port} · ai ${llmEnabled() ? 'on' : 'off (fallback answers)'}`));

export default app;
