import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { initDb, one, q } from '../src/db.js';
import { aiGate, clientIp, floodGuard, limit, RULES, sweepLimits, take, type Rule } from '../src/limits.js';
import { parseStatement } from '../src/statement.js';

before(() => initDb('memory://'));
const rule = (name: string, max: number, per: number): Rule => ({ name, max, per });
const times = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
type V = { Variables: { userId: string } };

test('allows the burst, refuses the next, and says how long to wait', async () => {
  const r = rule('burst', 3, 60);
  for (let i = 0; i < 3; i++) assert.equal(await take(r, 'a'), 0);
  const wait = await take(r, 'a');
  assert.ok(wait >= 18 && wait <= 20, `wait ${wait}`);
  assert.equal(await take(r, 'b'), 0, 'other people are unaffected');
});

test('refused requests do not push the wait further away', async () => {
  const r = rule('steady', 1, 60);
  await take(r, 'a');
  const waits = [];
  for (let i = 0; i < 5; i++) waits.push(await take(r, 'a'));
  assert.ok(waits.every((w) => w <= 60), waits.join());
});

test('capacity comes back over time', async () => {
  const r = rule('refill', 2, 1);
  await take(r, 'a');
  await take(r, 'a');
  assert.ok(await take(r, 'a'));
  await new Promise((res) => setTimeout(res, 600));
  assert.equal(await take(r, 'a'), 0);
});

test('parallel requests cannot slip past the limit', async () => {
  const results = await Promise.all(times(40, () => take(rule('race', 5, 600), 'a')));
  assert.equal(results.filter((w) => w === 0).length, 5);
});

test('costly work spends more, and more than the whole bucket is refused', async () => {
  const r = rule('cost', 10, 3600);
  assert.equal(await take(r, 'a', 8), 0);
  assert.ok(await take(r, 'a', 3));
  assert.equal(await take(r, 'a', 2), 0);
  assert.ok(await take(r, 'b', 11));
});

test('expired rows are swept, and no raw identifiers are stored', async () => {
  await take(rule('sweep', 1000, 1), 'someone@example.test');
  await take(rule('keep', 1, 3600), 'someone@example.test');
  await new Promise((res) => setTimeout(res, 50));
  await sweepLimits();
  const keys = (await q<{ key: string }>('select key from rate_limits')).map((r) => r.key);
  assert.ok(!keys.some((k) => k.startsWith('sweep:')));
  assert.ok(keys.some((k) => k.startsWith('keep:')));
  assert.ok(!keys.some((k) => k.includes('someone')));
});

test('the visitor address ignores X-Forwarded-For and groups an IPv6 network', async () => {
  const app = new Hono().get('/', (c) => c.text(clientIp(c)));
  const ip = async (headers: Record<string, string>) => (await app.request('/', { headers })).text();
  assert.equal(await ip({ 'x-forwarded-for': '9.9.9.9' }), 'unknown');
  assert.equal(await ip({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '9.9.9.9' }), '203.0.113.7');
  assert.equal(await ip({ 'cf-connecting-ip': '2001:db8:1:2:aaaa::1' }), await ip({ 'cf-connecting-ip': '2001:db8:1:2:bbbb:c:d:e' }));
  assert.notEqual(await ip({ 'cf-connecting-ip': '2001:db8:1:2::1' }), await ip({ 'cf-connecting-ip': '2001:db8:1:3::1' }));
  assert.equal(await ip({ 'cf-connecting-ip': '2001:db8::1' }), '2001:db8:0:0::/64');
  process.env.RENDER = 'true';
  assert.equal(await ip({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }), '203.0.113.9', 'on Render, visitors never collapse into one');
  assert.equal(await ip({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '9.9.9.9' }), '203.0.113.7');
  delete process.env.RENDER;
});

test('the middleware answers 429 with Retry-After and a readable message', async () => {
  const app = new Hono<V>().get('/', limit(rule('mw', 1, 30), 'ip', 'Slow down'), (c) => c.text('ok'));
  assert.equal((await app.request('/')).status, 200);
  const r = await app.request('/');
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '30');
  assert.deepEqual(await r.json(), { error: 'Slow down. Try again in 30 seconds.', code: 'rate_limited', retryAfter: 30 });
});

test('the flood guard cuts off one address, not everyone', async () => {
  const app = new Hono().use('*', floodGuard(5)).get('/', (c) => c.text('ok'));
  const hit = (ip: string) => app.request('/', { headers: { 'cf-connecting-ip': ip } });
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await hit('198.51.100.1')).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
  assert.equal((await hit('198.51.100.2')).status, 200);
});

test('the AI budget stops one person, then the whole app', async () => {
  process.env.GROQ_API_KEY = 'test-only';
  const spend = async (userId: string, cost: number) => {
    const app = new Hono<V>().get('/', async (c) => {
      c.set('userId', userId);
      return c.json(await aiGate(c)(cost));
    });
    return (await app.request('/')).json();
  };
  const each = RULES.aiUser.max;
  assert.equal(await spend('u0', each), true);
  assert.equal(await spend('u0', 1), false);
  let spent = each;
  for (let i = 1; spent + each <= RULES.aiAll.max; i++, spent += each) assert.equal(await spend(`u${i}`, each), true);
  assert.equal(await spend('late', each), false, 'the app-wide budget is spent');
  delete process.env.GROQ_API_KEY;
  assert.equal(await spend('nokey', 1), false);
});

test('a statement asks for AI by size, and an enormous one never reaches it', async () => {
  const asked: number[] = [];
  const no = async (units: number) => (asked.push(units), false);
  const row = '01/11/2026 Something 100.00\n';
  await parseStatement([row], no);
  await parseStatement([row + 'x'.repeat(35_000)], no);
  await parseStatement([row + 'x'.repeat(500_000)], no);
  assert.deepEqual(asked, [1, 4]);
});

test('the limits table is created by the normal migration', async () => {
  assert.ok(await one(`select 1 from information_schema.tables where table_name='rate_limits'`));
});
