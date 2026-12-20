import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clean, currencyOr, isRealDate, isUuid, likeLiteral, line, profilePatch, prose, txQuery } from '../src/validate.js';
import { parseDate } from '../src/statement.js';

const refused = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => assert.equal(schema.safeParse(v).success, false, JSON.stringify(v)?.slice(0, 60));

test('ordinary text is kept exactly, including characters that matter to SQL and HTML', () => {
  for (const s of ["M&S <3", "Rahul's café", 'किराया', "'; DROP TABLE users;--", '<script>alert(1)</script>', '👨‍👩‍👧 trip', '100% off'])
    assert.equal(line(60).parse(s), s);
});

test('invisible and broken characters are removed', () => {
  assert.equal(clean('a\u0000b\u001b\u202Ec\ud83d'), 'abc');
  assert.equal(line(60).parse('  two\n lines\t'), 'two lines');
  assert.equal(prose(60).parse(' one\r\ntwo '), 'one\ntwo');
  refused(line(60), '\u0000 \u0007');
  refused(line(5), '123456');
});

test('dates must exist', () => {
  for (const d of ['2026-02-28', '2028-02-29', '1999-12-31']) assert.ok(isRealDate(d), d);
  for (const d of ['2026-02-31', '2026-02-29', '2026-13-01', '0000-01-01', '2026-1-1', "2026-01-01'--"]) assert.ok(!isRealDate(d), d);
  assert.equal(parseDate('31/02/2026'), null);
  assert.equal(parseDate('28/02/2026'), '2026-02-28');
});

test('the profile drops unknown fields and refuses wrong types', () => {
  assert.deepEqual(profilePatch.parse(JSON.parse('{"name":"Priya","isAdmin":true,"junk":"x","__proto__":{"polluted":1}}')), { name: 'Priya' });
  for (const bad of [{ name: { a: 1 } }, { currency: '<b>' }, { plannedExpenses: { housing: '<img>' } }, { plannedExpenses: { nonsense: 1 } }, { monthlyBudget: -5 }, { language: 'x' }, { commitments: Array(31).fill({ label: 'a', amount: 1 }) }, { onboarding: { sections: { income: 'hacked' } } }])
    refused(profilePatch, bad);
});

test('everything the app sends to the profile is accepted', () => {
  const sent = [
    { name: 'Priya', ageRange: '25-34', employment: 'employed', occupation: 'Nurse', currency: 'INR', onboarding: { sections: { personal: 'done' } } },
    { name: 'Priya', occupation: null, currency: 'AED', language: 'hinglish' },
    { plannedExpenses: { housing: 20000, dining: 0, education: 500 }, debt: { total: 1, monthlyRepayment: 8500 }, onboarding: { sections: { expenses: 'done' } } },
    { savings: { current: null }, debt: { total: 0, monthlyRepayment: 0 }, commitments: [{ label: 'SIP / investments', amount: 5000 }], onboarding: { sections: { savings: 'partial' } } },
    { goals: ['build_savings'], challenges: ['no_plan'], onboarding: { sections: { goals: 'skipped' } } },
    { onboarding: { completed: true } },
    { onboarding: { mode: 'voice' } },
    { monthlyBudget: 60000 },
    { monthlyBudget: null },
    { notifications: { budget: true, goals: true, limits: true, summary: true, daily: false } },
  ];
  for (const s of sent) assert.deepEqual(profilePatch.parse(s), s);
});

test('list filters are checked, and wildcards match themselves', () => {
  assert.deepEqual(txQuery.parse({}), { limit: 200 });
  assert.equal(txQuery.parse({ limit: '9999' }).limit, 500);
  for (const bad of [{ limit: '-1' }, { limit: '1; DROP TABLE x' }, { month: "2026-12' OR 1=1" }, { type: 'all' }]) refused(txQuery, bad);
  assert.equal(likeLiteral('50%_\\'), '50\\%\\_\\\\');
});

test('ids and currencies', () => {
  assert.ok(isUuid(crypto.randomUUID()));
  assert.ok(!isUuid("1' OR '1'='1"));
  assert.equal(currencyOr('<b>'), 'INR');
  assert.equal(currencyOr('USD'), 'USD');
});
