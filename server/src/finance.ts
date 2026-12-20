import { q, one } from './db.js';
import { CATEGORY_LABEL, DISCRETIONARY } from './categories.js';
import { currencyOr } from './validate.js';

/**
 * The financial model. Every number Nemo shows or says comes from here, so the
 * dashboard, insights and AI answers always agree. Each figure is tagged as
 * `actual` (from recorded transactions) or `estimate` (from what the user told
 * us during onboarding, or a projection).
 */

export type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annually' | 'irregular';

export interface Profile {
  name?: string;
  ageRange?: string;
  employment?: string;
  occupation?: string;
  currency?: string;
  plannedExpenses?: Record<string, number>;
  savings?: { current?: number };
  debt?: { total?: number; monthlyRepayment?: number };
  commitments?: { label: string; amount: number }[];
  goals?: string[];
  challenges?: string[];
  monthlyBudget?: number | null;
  onboarding?: { completed?: boolean; sections?: Record<string, string>; mode?: 'manual' | 'voice' };
  notifications?: Record<string, boolean>;
  language?: 'auto' | 'en' | 'hinglish';
  [k: string]: unknown;
}

export interface Tx {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  source: string;
}

export interface UserData {
  profile: Profile;
  incomes: { id: string; label: string; source: string; amount: number; frequency: Frequency; is_primary: boolean }[];
  budgets: { category: string; monthly_limit: number }[];
  goals: {
    id: string;
    name: string;
    emoji: string;
    target: number;
    saved: number;
    monthly_contribution: number | null;
    deadline: string | null;
    completed_at: string | null;
  }[];
  txs: Tx[];
}

export function toMonthly(amount: number, freq: string) {
  switch (freq) {
    case 'weekly':
      return (amount * 52) / 12;
    case 'biweekly':
      return (amount * 26) / 12;
    case 'quarterly':
      return amount / 3;
    case 'annually':
      return amount / 12;
    default:
      return amount;
  }
}

/**
 * The user's wall clock, carried in a Date's UTC fields. The server runs in UTC, so
 * reading its own clock shifts "today", the month and the greeting by hours. Offset is
 * minutes east of UTC, sent by the app; India is the default for clients that don't.
 */
export const DEFAULT_UTC_OFFSET = 330;
export const localNow = (utcOffset = DEFAULT_UTC_OFFSET, at = new Date()) => new Date(at.getTime() + utcOffset * 60_000);

export const isMonth = (m: unknown): m is string => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

const iso = (d: Date) => d.toISOString().slice(0, 10);
export const monthKey = (d: Date | string) => (typeof d === 'string' ? d.slice(0, 7) : iso(d).slice(0, 7));
const round = (n: number) => Math.round(n * 100) / 100;

export async function loadUserData(userId: string): Promise<UserData> {
  const [p, incomes, budgets, goals, txs] = await Promise.all([
    one<{ data: Profile }>('select data from profiles where user_id=$1', [userId]),
    q('select id,label,source,amount,frequency,is_primary from incomes where user_id=$1 order by is_primary desc, created_at', [userId]),
    q('select category, monthly_limit from budgets where user_id=$1', [userId]),
    q(
      `select id,name,emoji,target,saved,monthly_contribution,to_char(deadline,'YYYY-MM-DD') as deadline,completed_at
       from goals where user_id=$1 order by created_at`,
      [userId],
    ),
    q(
      `select id,to_char(date,'YYYY-MM-DD') as date,description,amount,type,category,source
       from transactions where user_id=$1 and date > now() - interval '400 days' order by date desc, created_at desc`,
      [userId],
    ),
  ]);
  // A bad currency saved by an older version would make every amount fail to format.
  return { profile: { ...p?.data, currency: currencyOr(p?.data?.currency) }, incomes: incomes as any, budgets: budgets as any, goals: goals as any, txs: txs as any };
}

/** Latest month that has transactions (never a future one), or the current month. */
export function defaultMonth(data: UserData, today: Date) {
  const cur = monthKey(today);
  const latest = data.txs.find((t) => monthKey(t.date) <= cur); // newest first
  return latest ? monthKey(latest.date) : cur;
}

type Stream = UserData['incomes'][number];

/**
 * Streams that count as monthly income. On-and-off money isn't promised every month, so
 * it only counts when it's all the user has told us about.
 */
function regularStreams(incomes: Stream[]) {
  const regular = incomes.filter((i) => i.frequency !== 'irregular');
  return regular.length ? regular : incomes;
}

/**
 * Income we still expect in a month, on top of what is recorded. Without this, the first
 * small credit (a refund, a side gig) would replace the whole salary in "left this month".
 */
function pendingIncome(streams: Stream[], stated: number, credits: Tx[], isCurrentMonth: boolean) {
  const earned = credits.filter((t) => t.category !== 'refund');
  const sum = (xs: Tx[]) => xs.reduce((s, t) => s + t.amount, 0);
  if (!earned.length) return stated;
  // Side income paid yearly or quarterly lands in one go; don't expect a slice of it monthly.
  const monthly = streams.filter((i) => i.is_primary || !['annually', 'quarterly'].includes(i.frequency));
  const expected = monthly.reduce((s, i) => s + toMonthly(i.amount, i.frequency), 0);
  // Pay varies, so a payment of at least half the usual size counts as having arrived.
  const arrived = (got: number, want: number) => got >= want * 0.5;
  if (!isCurrentMonth) return arrived(sum(earned), expected) ? 0 : expected - sum(earned);

  let pending = 0;
  for (const source of new Set(monthly.map((i) => i.source))) {
    const group = monthly.filter((i) => i.source === source);
    const want = group.reduce((s, i) => s + toMonthly(i.amount, i.frequency), 0);
    const got = sum(earned.filter((t) => t.category === source));
    const onePayday = group.length === 1 && !['weekly', 'biweekly'].includes(group[0].frequency);
    const irregular = group.every((i) => i.frequency === 'irregular');
    if (got > 0 && (irregular || (onePayday && arrived(got, want)))) continue;
    pending += Math.max(0, want - got);
  }
  // A credit we couldn't classify may well be the pay we're waiting for: never count both.
  const unclassified = monthly.some((i) => i.source === 'other_income') ? 0 : sum(earned.filter((t) => t.category === 'other_income'));
  return Math.max(0, pending - unclassified);
}

function merchantKey(desc: string) {
  return desc
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !['upi', 'pos', 'debit', 'card', 'payment', 'txn', 'ref', 'the', 'via'].includes(w))
    .slice(0, 2)
    .join(' ');
}

export function detectSubscriptions(txs: Tx[]) {
  const map = new Map<string, { name: string; amount: number; lastDate: string; count: number }>();
  for (const t of txs) {
    if (t.type !== 'expense' || t.category !== 'subscriptions') continue;
    const k = merchantKey(t.description) || t.description.toLowerCase();
    const cur = map.get(k);
    if (!cur) map.set(k, { name: t.description, amount: t.amount, lastDate: t.date, count: 1 });
    else cur.count++;
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}

function snapshotCore(data: UserData, month: string | undefined, today: Date) {
  const m = isMonth(month) ? month : defaultMonth(data, today);
  const [y, mo] = m.split('-').map(Number);
  const daysInMonth = new Date(y, mo, 0).getDate();
  const isCurrentMonth = m === monthKey(today);
  const dayOfMonth = isCurrentMonth ? today.getUTCDate() : daysInMonth;
  const daysLeft = isCurrentMonth ? daysInMonth - dayOfMonth + 1 : 0;
  const profile = data.profile;

  const monthTx = data.txs.filter((t) => monthKey(t.date) === m);
  const incomeActual = round(monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0));
  const spentActual = round(monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0));
  const streams = regularStreams(data.incomes);
  const incomeStated = round(streams.reduce((s, i) => s + toMonthly(i.amount, i.frequency), 0));

  const planned = profile.plannedExpenses ?? {};
  const debtRepayment = Number(profile.debt?.monthlyRepayment) || 0;
  // Loan repayments are tracked under debt; don't count a "debt" spending line twice.
  const plannedTotal = round(Object.entries(planned).reduce((s, [k, v]) => s + (k === 'debt' && debtRepayment ? 0 : Number(v) || 0), 0));
  const otherCommitments = round((profile.commitments ?? []).reduce((s, c) => s + (Number(c.amount) || 0), 0));

  // Category breakdown (actual) with budget + plan alongside.
  const budgetMap = new Map(data.budgets.map((b) => [b.category, b.monthly_limit]));
  const catTotals = new Map<string, number>();
  for (const t of monthTx) if (t.type === 'expense') catTotals.set(t.category, (catTotals.get(t.category) ?? 0) + t.amount);
  const cats = new Set([...catTotals.keys(), ...budgetMap.keys()]);
  const byCategory = [...cats]
    .map((c) => {
      const actual = round(catTotals.get(c) ?? 0);
      const budget = budgetMap.get(c) ?? null;
      return {
        category: c,
        label: CATEGORY_LABEL[c] ?? c,
        actual,
        budget,
        planned: planned[c] ?? null,
        share: spentActual ? actual / spentActual : 0,
        pctOfBudget: budget ? actual / budget : null,
      };
    })
    .sort((a, b) => b.actual - a.actual);

  // Budget: the monthly budget the user set, else their onboarding plan with any category limits swapped in.
  // Category limits alone never make a monthly budget: a limit on shopping says nothing about rent.
  let budgetTotal: number | null = null;
  let budgetSource: 'custom' | 'plan' | null = null;
  if (profile.monthlyBudget) {
    budgetTotal = profile.monthlyBudget;
    budgetSource = 'custom';
  } else if (plannedTotal) {
    const perCategory = { ...planned, ...Object.fromEntries(budgetMap) };
    // EMIs appear as transactions, so the budget must leave room for them, once.
    const debtLine = budgetMap.has('debt') ? 0 : debtRepayment;
    budgetTotal = round(Object.entries(perCategory).reduce((s, [k, v]) => s + (k === 'debt' && debtLine ? 0 : Number(v) || 0), debtLine));
    budgetSource = 'plan';
  }
  const budgetLeft = budgetTotal != null ? round(budgetTotal - spentActual) : null;

  // Income for "left this month": what actually arrived, plus regular pay that's still to come.
  const credits = monthTx.filter((t) => t.type === 'income');
  const incomePending = round(pendingIncome(streams, incomeStated, credits, isCurrentMonth));
  const incomeForMonth = round(incomeActual + incomePending);
  const incomeBasis = incomePending > 0 ? 'estimate' : credits.some((t) => t.category !== 'refund') ? 'actual' : 'none';
  const leftThisMonth = incomeBasis === 'none' ? null : round(incomeForMonth - spentActual);
  // Projection: fixed monthly costs (rent, EMIs, bills, subscriptions) happen once, so only
  // day-to-day spending is extrapolated. Avoids "on pace for 2x" because rent landed on the 1st.
  const FIXED = new Set(['housing', 'debt', 'bills', 'subscriptions', 'education']);
  const fixedSpent = monthTx.filter((t) => t.type === 'expense' && FIXED.has(t.category)).reduce((s, t) => s + t.amount, 0);
  const projectedSpend =
    isCurrentMonth && dayOfMonth >= 3 ? round(fixedSpent + ((spentActual - fixedSpent) / dayOfMonth) * daysInMonth) : null;
  const spendable = budgetLeft ?? leftThisMonth;
  const dailyAllowance = isCurrentMonth && spendable != null && daysLeft > 0 ? round(Math.max(0, spendable) / daysLeft) : null;

  // Cumulative daily spend for the pace chart (actual), with the budget pace line (estimate).
  const daily: number[] = new Array(daysInMonth).fill(0);
  for (const t of monthTx) if (t.type === 'expense') daily[Number(t.date.slice(8, 10)) - 1] += t.amount;
  const cumulative: number[] = [];
  daily.reduce((acc, v, i) => {
    const n = acc + v;
    if (i < dayOfMonth) cumulative.push(round(n));
    return n;
  }, 0);

  // Previous month for comparison.
  const prev = new Date(y, mo - 2, 1);
  const prevKey = monthKey(new Date(Date.UTC(prev.getFullYear(), prev.getMonth(), 1)));
  const prevSpent = round(
    data.txs.filter((t) => t.type === 'expense' && monthKey(t.date) === prevKey).reduce((s, t) => s + t.amount, 0),
  );

  const subs = detectSubscriptions(data.txs.filter((t) => monthKey(t.date) <= m));
  const subscriptionsMonthly = round(
    subs.filter((s) => monthKey(s.lastDate) >= prevKey).reduce((s, x) => s + x.amount, 0),
  );

  const goalsSaved = round(data.goals.reduce((s, g) => s + g.saved, 0));
  const goalsTarget = round(data.goals.reduce((s, g) => s + g.target, 0));
  const discretionary = round(byCategory.filter((c) => DISCRETIONARY.has(c.category)).reduce((s, c) => s + c.actual, 0));
  const surplusPlan = incomeStated ? round(incomeStated - plannedTotal - debtRepayment - otherCommitments) : null;

  const months = [...new Set(data.txs.map((t) => monthKey(t.date)))].sort().reverse();

  const snapshot = {
    month: m,
    monthLabel: new Date(y, mo - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' }),
    isCurrentMonth,
    dayOfMonth,
    daysInMonth,
    daysLeft,
    currency: profile.currency ?? 'INR',
    income: { stated: incomeStated, actual: incomeActual, pending: incomePending, forMonth: incomeForMonth, basis: incomeBasis, streams: data.incomes },
    spent: { actual: spentActual, projected: projectedSpend, previousMonth: prevSpent || null, byCategory, cumulative },
    leftThisMonth,
    budget: { total: budgetTotal, source: budgetSource, left: budgetLeft, dailyAllowance },
    commitments: { debtRepayment, other: otherCommitments, items: profile.commitments ?? [], debtTotal: Number(profile.debt?.total) || 0 },
    savings: { current: Number(profile.savings?.current) || 0, goalsSaved, goalsTarget },
    plan: { plannedExpenses: planned, plannedTotal, surplus: surplusPlan },
    discretionary,
    subscriptions: { items: subs, monthly: subscriptionsMonthly },
    goals: data.goals,
    txCount: monthTx.length,
    months,
  };
  return snapshot;
}

type SnapshotCore = ReturnType<typeof snapshotCore>;
export type Snapshot = SnapshotCore & { insights: Insight[] };

/** `today` is the user's wall clock (see localNow) and is required: the server's own clock is wrong for them. */
export function computeSnapshot(data: UserData, month: string | undefined, today: Date): Snapshot {
  const core = snapshotCore(data, month, today);
  return { ...core, insights: buildInsights(core) };
}

export interface Insight {
  id: string;
  tone: 'good' | 'warn' | 'info';
  title: string;
  body: string;
  cta?: { label: string; route: string };
  ask?: string;
}

export function fmt(n: number, currency = 'INR') {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(Math.round(n));
}

function buildInsights(s: SnapshotCore): Insight[] {
  const out: Insight[] = [];
  const c = s.currency;
  const top = s.spent.byCategory.find((x) => x.actual > 0);

  if (s.leftThisMonth != null && s.spent.actual > 0 && s.leftThisMonth < 0) {
    out.push({
      id: 'over-income',
      tone: 'warn',
      title: `You've spent ${fmt(-s.leftThisMonth, c)} more than ${s.income.basis === 'estimate' ? 'you expect to earn' : 'you earned'}`,
      body: `Spending this month is ${fmt(s.spent.actual, c)} against ${fmt(s.income.forMonth, c)} of income.`,
      ask: 'Am I spending more than I earn?',
    });
  }
  if (s.budget.total && s.budget.left != null && s.budget.left < 0) {
    out.push({
      id: 'over-budget',
      tone: 'warn',
      title: `${fmt(-s.budget.left, c)} over your ${s.isCurrentMonth ? 'monthly' : s.monthLabel.split(' ')[0]} budget`,
      body: `${fmt(s.spent.actual, c)} spent against a ${fmt(s.budget.total, c)} budget${s.budget.source === 'plan' ? ' (from your spending plan)' : ''}.`,
      ask: 'Where did I go over budget, and what should I cut?',
    });
  }
  for (const cat of s.spent.byCategory) {
    if (cat.budget && cat.actual > cat.budget) {
      out.push({
        id: `over-${cat.category}`,
        tone: 'warn',
        title: `${cat.label} is ${fmt(cat.actual - cat.budget, c)} over budget`,
        body: `${fmt(cat.actual, c)} spent of a ${fmt(cat.budget, c)} limit.`,
        cta: { label: 'Adjust budget', route: '/plan' },
        ask: `How can I cut back on ${cat.label.toLowerCase()}?`,
      });
    } else if (cat.budget && cat.actual >= cat.budget * 0.85 && s.isCurrentMonth) {
      out.push({
        id: `near-${cat.category}`,
        tone: 'warn',
        title: `${cat.label} is at ${Math.round((cat.actual / cat.budget) * 100)}% of its budget`,
        body: `${fmt(cat.budget - cat.actual, c)} left for the next ${s.daysLeft} days.`,
        cta: { label: 'See spending', route: `/money?category=${cat.category}` },
      });
    }
  }
  if (s.budget.total && s.spent.projected && s.spent.projected > s.budget.total * 1.05) {
    out.push({
      id: 'pace',
      tone: 'warn',
      title: `On pace to spend ~${fmt(s.spent.projected, c)} this month`,
      body: `That's ~${fmt(s.spent.projected - s.budget.total, c)} above your ${fmt(s.budget.total, c)} budget if nothing changes.`,
      ask: 'Can I afford to spend more this month?',
    });
  }
  if (top) {
    out.push({
      id: 'top-category',
      tone: 'info',
      title: `${top.label} is your largest expense`,
      body: `${fmt(top.actual, c)} — ${Math.round(top.share * 100)}% of everything you spent in ${s.monthLabel.split(' ')[0]}.`,
      cta: { label: 'Breakdown', route: `/money?category=${top.category}` },
      ask: 'Where am I spending most of my money?',
    });
  }
  if (s.subscriptions.items.length >= 2) {
    out.push({
      id: 'subs',
      tone: 'info',
      title: `${s.subscriptions.items.length} recurring subscriptions`,
      body: `About ${fmt(s.subscriptions.monthly, c)} a month. Worth a quick review of what you still use.`,
      ask: 'How much am I spending on subscriptions?',
    });
  }
  if (s.leftThisMonth != null && s.leftThisMonth > 0 && s.spent.actual > 0) {
    out.push({
      id: 'remaining',
      tone: 'good',
      title: `${fmt(s.leftThisMonth, c)} left after recorded expenses`,
      body:
        s.income.basis === 'estimate'
          ? `Includes ${fmt(s.income.pending, c)} of regular income from your profile that isn't recorded yet.`
          : `Based on the income and expenses recorded in ${s.monthLabel.split(' ')[0]}.`,
      ask: 'How much should I save from my paycheck?',
    });
  }
  if (s.discretionary > 0 && s.spent.actual > 0) {
    const save = s.discretionary * 0.2;
    out.push({
      id: 'trim',
      tone: 'good',
      title: `Trim ~${fmt(save, c)} a month from extras`,
      body: `Dining, shopping, entertainment and subscriptions add up to ${fmt(s.discretionary, c)}. Cutting 20% would free ~${fmt(save, c)}.`,
      ask: 'How can I reduce my monthly expenses?',
    });
  }
  for (const g of s.goals) {
    if (!g.completed_at && g.target > 0 && g.saved / g.target >= 0.75) {
      out.push({
        id: `goal-${g.id}`,
        tone: 'good',
        title: `${g.emoji} ${g.name} is ${Math.round((g.saved / g.target) * 100)}% funded`,
        body: `${fmt(g.target - g.saved, c)} to go.`,
        cta: { label: 'Add money', route: '/plan' },
      });
    }
  }
  return out.slice(0, 8);
}
