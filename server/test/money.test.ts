import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guessCategory } from '../src/categories.js';
import { computeSnapshot, localNow, type Tx, type UserData } from '../src/finance.js';
import { fallbackAnswer } from '../src/nemo.js';
import { markDuplicates, type ParsedTx } from '../src/statement.js';

const NOW = new Date('2026-12-20T12:00:00Z'); // wall clock: 20 Dec, noon
let n = 0;
const tx = (date: string, amount: number, category: string, type: Tx['type'] = 'expense'): Tx => ({ id: `t${n++}`, date, description: category, amount, type, category, source: 'manual' });
const credit = (date: string, amount: number, category: string) => tx(date, amount, category, 'income');
const stream = (amount: number, frequency = 'monthly', source = 'salary', is_primary = true) => ({ id: `i${n++}`, label: source, source, amount, frequency, is_primary }) as UserData['incomes'][number];
const user = (p: Partial<UserData>): UserData => ({ profile: {}, incomes: [], budgets: [], goals: [], ...p, txs: [...(p.txs ?? [])].sort((a, b) => b.date.localeCompare(a.date)) });
const income = (p: Partial<UserData>, month?: string) => computeSnapshot(user(p), month, NOW).income;

test('a small refund does not replace the salary', () => {
  const s = computeSnapshot(user({ incomes: [stream(85000)], txs: [credit('2026-12-02', 500, 'refund'), tx('2026-12-03', 10000, 'shopping')] }), undefined, NOW);
  assert.equal(s.leftThisMonth, 75500);
  assert.equal(s.income.basis, 'estimate');
  assert.ok(!s.insights.some((i) => i.id === 'over-income'));
});

test('once the salary lands, only recorded income counts', () => {
  const i = income({ incomes: [stream(85000)], txs: [credit('2026-12-01', 83200, 'salary'), credit('2026-12-02', 500, 'refund')] });
  assert.deepEqual([i.forMonth, i.pending, i.basis], [83700, 0, 'actual']);
});

test('side income recorded before payday adds to the expected salary', () => {
  const i = income({ incomes: [stream(85000), stream(12000, 'irregular', 'freelance', false)], txs: [credit('2026-12-05', 9000, 'freelance')] });
  assert.deepEqual([i.forMonth, i.pending], [94000, 85000]);
});

test('a salary credit we could not classify is not counted twice', () => {
  const i = income({ incomes: [stream(85000)], txs: [credit('2026-12-01', 85000, 'other_income')] });
  assert.deepEqual([i.forMonth, i.basis], [85000, 'actual']);
});

test('weekly pay keeps expecting the remaining weeks', () => {
  const i = income({ incomes: [stream(12000, 'weekly')], txs: [credit('2026-12-04', 12000, 'salary'), credit('2026-12-11', 12000, 'salary'), credit('2026-12-18', 12000, 'salary')] });
  assert.equal(i.forMonth, 52000);
});

test('a finished month trusts what was recorded', () => {
  const i = income({ incomes: [stream(85000), stream(12000, 'monthly', 'freelance', false)], txs: [credit('2026-11-01', 85000, 'salary')] }, '2026-11');
  assert.deepEqual([i.forMonth, i.basis], [85000, 'actual']);
});

test('yearly side income is not expected as a monthly slice', () => {
  const i = income({ incomes: [stream(85000), stream(120000, 'annually', 'investment', false)], txs: [credit('2026-12-01', 85000, 'salary')] });
  assert.deepEqual([i.forMonth, i.basis], [85000, 'actual']);
});

test('irregular income counts only when it is all there is', () => {
  assert.equal(income({ incomes: [stream(85000), stream(12000, 'irregular', 'freelance', false)] }).stated, 85000);
  assert.equal(income({ incomes: [stream(30000, 'irregular', 'freelance')] }).stated, 30000);
});

test('a lone refund with no known income is not treated as earnings', () => {
  const s = computeSnapshot(user({ txs: [credit('2026-12-02', 500, 'refund'), tx('2026-12-03', 10000, 'shopping')] }), undefined, NOW);
  assert.equal(s.leftThisMonth, null);
});

test('today, the month and the hour follow the user, not the server', () => {
  const at = new Date('2026-12-31T20:00:00Z'); // 1:30 am on 1 Jan in India
  const ist = localNow(330, at);
  assert.equal(ist.getUTCHours(), 1);
  const s = computeSnapshot(user({ txs: [tx('2027-01-01', 300, 'dining')] }), undefined, ist);
  assert.deepEqual([s.month, s.isCurrentMonth, s.dayOfMonth, s.daysLeft], ['2027-01', true, 1, 31]);
  assert.equal(computeSnapshot(user({}), undefined, localNow(-300, at)).month, '2026-12');
});

test('future-dated rows and malformed months do not move the dashboard', () => {
  const data = user({ txs: [tx('2027-03-01', 300, 'dining'), tx('2026-12-01', 200, 'dining')] });
  assert.equal(computeSnapshot(data, undefined, NOW).month, '2026-12');
  assert.equal(computeSnapshot(data, '2026-13', NOW).month, '2026-12');
});

test('a limit on one category does not become the budget for the whole month', () => {
  const base = { profile: { plannedExpenses: { housing: 22000, shopping: 5300 }, debt: { monthlyRepayment: 8500 } }, txs: [tx('2026-12-01', 22000, 'housing'), tx('2026-12-07', 7798, 'shopping')] };
  const budget = (p: Partial<UserData>) => computeSnapshot(user({ ...base, ...p }), undefined, NOW).budget;
  assert.equal(budget({}).total, 35800);
  assert.equal(budget({ budgets: [{ category: 'shopping', monthly_limit: 7000 }] }).total, 37500);
  assert.equal(budget({ budgets: [{ category: 'debt', monthly_limit: 9000 }] }).total, 36300);
  assert.equal(budget({ profile: {}, budgets: [{ category: 'shopping', monthly_limit: 7000 }] }).total, null);
  assert.equal(budget({ profile: { ...base.profile, monthlyBudget: 60000 }, budgets: [{ category: 'shopping', monthly_limit: 7000 }] }).total, 60000);
});

test('EMIs seen only in transactions count as commitments', () => {
  const a = fallbackAnswer(user({ txs: [tx('2026-12-01', 22000, 'housing'), tx('2026-12-05', 8500, 'debt')] }), 'What are my biggest financial commitments?', NOW);
  assert.match(a.text, /₹30,500 a month/);
});

test('"current month" is not read as rent', () => {
  const a = fallbackAnswer(user({ txs: [tx('2026-12-01', 22000, 'housing')] }), 'How much did I spend in the current month?', NOW);
  assert.doesNotMatch(a.text, /on housing/);
});

test('categories match whole words, not fragments', () => {
  const cases: [string, string][] = [
    ['Chemist Warehouse', 'health'], ['Coca Cola', 'other'], ['Current account fee', 'other'], ['UPI/PARENTS', 'other'], ['Business cards', 'other'], ['Premium Tyres', 'transport'],
    ['UPI/OLA CABS/ola@ybl', 'transport'], ['UBERTRIP', 'transport'], ['IMPS/RENT/MR RAJESH KUMAR', 'housing'], ['ACH/HDFC BANK PERSONAL LOAN EMI', 'debt'], ['EMI_4432', 'debt'],
    ['NETFLIXCOM', 'subscriptions'], ['SWIGGYINSTAMART', 'groceries'], ['UPI/SWIGGY/swiggy@icici/Order 88213', 'dining'], ['Uber Eats', 'dining'], ['Medical store', 'health'],
  ];
  for (const [d, want] of cases) assert.equal(guessCategory(d, 'expense'), want, d);
});

test('re-imported rows are left out, genuine repeats are kept', () => {
  const p = (date: string, amount: number, type: 'income' | 'expense' = 'expense'): ParsedTx => ({ id: `p${n++}`, date, description: 'Swiggy', amount, type, category: 'dining', confidence: 'high', include: true });
  const statement = [p('2026-11-02', 300), p('2026-11-02', 300), p('2026-11-03', 99.9), p('2026-11-03', 300, 'income')];
  const included = (existing: ParsedTx[]) => markDuplicates(statement, existing).map((t) => t.include);
  assert.deepEqual(included([]), [true, true, true, true]);
  assert.deepEqual(included(statement), [false, false, false, false]);
  assert.deepEqual(included([p('2026-11-02', 300)]), [false, true, true, true]);
});
