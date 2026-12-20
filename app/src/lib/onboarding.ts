import { useEffect } from 'react';
import { create } from 'zustand';
import { api, useAuth } from './api';
import { invalidateMoney, type Profile } from './queries';
import { toast } from '@/components/ui';

export type SectionKey = 'personal' | 'income' | 'expenses' | 'savings' | 'goals';
export const SECTIONS: { key: SectionKey; title: string; blurb: string; emoji: string; required?: boolean; voicePrompt: string }[] = [
  { key: 'personal', title: 'About you', blurb: 'Name, age, what you do', emoji: '👋', required: true, voicePrompt: "Let's start simple. Tell me your name, roughly how old you are, and what you do for work." },
  { key: 'income', title: 'Your income', blurb: 'What comes in, and how often', emoji: '💸', required: true, voicePrompt: 'How much money comes into your account each month after tax? And is it a salary, freelance, or something else? Mention any side income too.' },
  { key: 'expenses', title: 'Monthly spending', blurb: 'Rent, food, bills and the rest', emoji: '🧾', voicePrompt: 'Roughly what do you spend each month? Rent, groceries, eating out, transport, bills, shopping, subscriptions — whatever comes to mind.' },
  { key: 'savings', title: 'Savings & debt', blurb: 'What you have and what you owe', emoji: '🫙', voicePrompt: 'How much do you have saved right now? And do you have any loans or credit card debt — how much do you pay back each month?' },
  { key: 'goals', title: 'Goals & challenges', blurb: 'What you want, what’s hard', emoji: '🎯', voicePrompt: 'What do you want to get better at with money? And what feels hardest right now — saving, overspending, or not having a plan?' },
];

export const AGE_RANGES = ['18-24', '25-34', '35-44', '45-54', '55+'];
export const EMPLOYMENT = [
  { key: 'employed', label: 'Salaried' },
  { key: 'self_employed', label: 'Self-employed' },
  { key: 'freelancer', label: 'Freelancer' },
  { key: 'student', label: 'Student' },
  { key: 'unemployed', label: 'Between jobs' },
  { key: 'retired', label: 'Retired' },
];
export const FREQUENCIES = [
  { key: 'monthly', label: 'Monthly' },
  { key: 'biweekly', label: 'Every 2 weeks' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'annually', label: 'Yearly' },
];
export const INCOME_SOURCES = [
  { key: 'salary', label: 'Salary' },
  { key: 'freelance', label: 'Freelance' },
  { key: 'business', label: 'Business' },
  { key: 'investment', label: 'Investments' },
  { key: 'other_income', label: 'Other' },
];
export const GOALS = [
  { key: 'build_savings', label: 'Build my savings', emoji: '🫙' },
  { key: 'reduce_spending', label: 'Cut unnecessary spending', emoji: '✂️' },
  { key: 'manage_expenses', label: 'Manage monthly expenses', emoji: '🗓️' },
  { key: 'reduce_debt', label: 'Pay off debt', emoji: '🔓' },
  { key: 'major_purchase', label: 'Save for something big', emoji: '🏡' },
  { key: 'wellness', label: 'Feel calmer about money', emoji: '🌿' },
];
export const CHALLENGES = [
  { key: 'difficulty_saving', label: 'Saving never seems to happen' },
  { key: 'spending_more', label: 'I spend more than I plan' },
  { key: 'allocate_paycheck', label: 'Not sure how to split my paycheck' },
  { key: 'managing_expenses', label: 'Keeping track of expenses' },
  { key: 'no_plan', label: 'I don’t have a clear plan' },
];
export const EXPENSE_FIELDS = [
  { key: 'housing', label: 'Rent / housing', typical: 0.28 },
  { key: 'groceries', label: 'Groceries', typical: 0.1 },
  { key: 'dining', label: 'Eating out & delivery', typical: 0.06 },
  { key: 'transport', label: 'Transport', typical: 0.05 },
  { key: 'bills', label: 'Utilities & bills', typical: 0.05 },
  { key: 'shopping', label: 'Shopping', typical: 0.06 },
  { key: 'entertainment', label: 'Entertainment', typical: 0.03 },
  { key: 'subscriptions', label: 'Subscriptions', typical: 0.02 },
  { key: 'health', label: 'Healthcare', typical: 0.03 },
  { key: 'other', label: 'Other regular costs', typical: 0.03 },
];

export const toMonthly = (amount: number, f: string) =>
  f === 'weekly' ? (amount * 52) / 12 : f === 'biweekly' ? (amount * 26) / 12 : f === 'annually' ? amount / 12 : f === 'quarterly' ? amount / 3 : amount;

export type Extra = { label: string; amount: number; frequency: string; source: string };
export type Draft = {
  name: string;
  ageRange?: string;
  employment?: string;
  occupation?: string;
  currency: string;
  income: { amount?: number; frequency: string; source: string; label?: string };
  extras: Extra[];
  hasExtras?: boolean;
  expenses: Record<string, number | undefined>;
  savings?: number;
  hasDebt?: boolean;
  debtTotal?: number;
  monthlyRepayment?: number;
  commitments: { label: string; amount: number }[];
  goals: string[];
  challenges: string[];
  bigGoal?: { name: string; target?: number; emoji: string };
};

const emptyDraft = (): Draft => ({ name: '', currency: 'INR', income: { frequency: 'monthly', source: 'salary' }, extras: [], expenses: {}, commitments: [], goals: [], challenges: [] });

type OBState = {
  draft: Draft;
  loaded: boolean;
  /** Edited since it was last loaded or saved. A clean draft can be refreshed from the server; a dirty one can't. */
  dirty: boolean;
  set: (patch: Partial<Draft>) => void;
  hydrateFrom: (profile: Profile, incomes: any[]) => void;
  reset: () => void;
};

export const useOnboarding = create<OBState>((set) => ({
  draft: emptyDraft(),
  loaded: false,
  dirty: false,
  set: (patch) => set((s) => ({ draft: { ...s.draft, ...patch }, dirty: true })),
  reset: () => set({ draft: emptyDraft(), loaded: false, dirty: false }),
  hydrateFrom: (p, incomes) =>
    set(() => {
      const primary = incomes.find((i) => i.is_primary) ?? incomes[0];
      return {
        loaded: true,
        dirty: false,
        draft: {
          ...emptyDraft(),
          name: p.name ?? '',
          ageRange: p.ageRange,
          employment: p.employment,
          occupation: p.occupation,
          currency: p.currency ?? 'INR',
          income: primary ? { amount: primary.amount, frequency: primary.frequency, source: primary.source, label: primary.label } : { frequency: 'monthly', source: 'salary' },
          extras: incomes.filter((i) => i !== primary).map((i) => ({ label: i.label, amount: i.amount, frequency: i.frequency, source: i.source })),
          hasExtras: incomes.length > 1 ? true : undefined,
          expenses: { ...(p.plannedExpenses ?? {}) },
          savings: p.savings?.current,
          hasDebt: p.debt?.total || p.debt?.monthlyRepayment ? true : p.debt ? false : undefined,
          debtTotal: p.debt?.total,
          monthlyRepayment: p.debt?.monthlyRepayment,
          commitments: p.commitments ?? [],
          goals: p.goals ?? [],
          challenges: p.challenges ?? [],
        },
      };
    }),
}));

/** Monthly total, as the server counts it: on-and-off money only counts when there's nothing regular. */
export function monthlyTotal(list: { amount: number; frequency: string }[]) {
  const regular = list.filter((i) => i.frequency !== 'irregular');
  return (regular.length ? regular : list).reduce((s, i) => s + toMonthly(i.amount, i.frequency), 0);
}

export const monthlyIncome = (d: Draft) =>
  monthlyTotal([...(d.income.amount ? [{ amount: d.income.amount, frequency: d.income.frequency }] : []), ...d.extras.filter((e) => e.amount > 0)]);

/** Persist one section. Incomes live in their own table; everything else in the profile. */
export async function saveSection(key: SectionKey, d: Draft, status: 'done' | 'partial' | 'skipped' = 'done') {
  const sections = { [key]: status };
  switch (key) {
    case 'personal':
      await api('/profile', { method: 'PATCH', body: { name: d.name.trim() || undefined, ageRange: d.ageRange, employment: d.employment, occupation: d.occupation, currency: d.currency, onboarding: { sections } } });
      break;
    case 'income': {
      const row = (i: { label?: string; source: string; amount: number; frequency: string }, is_primary: boolean) => ({
        label: i.label?.trim().slice(0, 60) || labelFor(i.source),
        source: i.source,
        amount: i.amount,
        frequency: i.frequency,
        is_primary,
      });
      const { amount } = d.income;
      // Leaving early with the amount blank is an unfinished answer, not a request to delete what's saved.
      if (amount || status !== 'partial')
        await api('/incomes', { method: 'PUT', body: [...(amount ? [row({ ...d.income, amount }, true)] : []), ...d.extras.filter((e) => e.amount > 0).map((e) => row(e, false))] });
      await api('/profile', { method: 'PATCH', body: { onboarding: { sections } } });
      break;
    }
    case 'expenses': {
      const clean = Object.fromEntries(Object.entries(d.expenses).filter(([, v]) => typeof v === 'number' && v >= 0));
      await api('/profile', { method: 'PATCH', body: { plannedExpenses: clean, onboarding: { sections } } });
      break;
    }
    case 'savings':
      await api('/profile', {
        method: 'PATCH',
        body: {
          savings: { current: d.savings ?? null },
          debt: { total: d.hasDebt ? (d.debtTotal ?? 0) : 0, monthlyRepayment: d.hasDebt ? (d.monthlyRepayment ?? 0) : 0 },
          commitments: d.commitments.filter((c) => c.label && c.amount > 0),
          onboarding: { sections },
        },
      });
      break;
    case 'goals':
      await api('/profile', { method: 'PATCH', body: { goals: d.goals, challenges: d.challenges, onboarding: { sections } } });
      if (d.bigGoal?.name && d.bigGoal.target) {
        const goals = await api<any[]>('/goals');
        if (!goals.some((g) => g.name.toLowerCase() === d.bigGoal!.name.toLowerCase()))
          await api('/goals', { body: { name: d.bigGoal.name, emoji: d.bigGoal.emoji, target: d.bigGoal.target } });
      }
      break;
  }
  // Refresh first: a clean draft is refilled from the cache, which must already hold this save.
  await invalidateMoney();
  if (useOnboarding.getState().draft === d) useOnboarding.setState({ dirty: false });
}

/** Keep answers when someone leaves a section early. Opening one and backing out changes nothing. */
export function saveOnLeave(key: SectionKey) {
  const { draft, dirty } = useOnboarding.getState();
  if (!dirty) return;
  saveSection(key, draft, 'partial').catch(() => {
    if (useOnboarding.getState().dirty) toast({ title: 'Couldn’t save your answers', body: 'They’re still filled in. Open the section again to save them.', tone: 'warn' });
  });
}

const labelFor = (src: string) => INCOME_SOURCES.find((s) => s.key === src)?.label ?? 'Income';

/** Load saved answers into the draft if this screen was opened directly. */
export function useEnsureDraft() {
  const loaded = useOnboarding((s) => s.loaded);
  const hydrate = useOnboarding((s) => s.hydrateFrom);
  useEffect(() => {
    if (loaded) return;
    let alive = true;
    void Promise.all([api<{ profile: Profile }>('/me'), api<any[]>('/incomes')])
      .then(([me, inc]) => {
        if (alive && !useOnboarding.getState().loaded) hydrate(me.profile, inc);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [loaded, hydrate]);
  return loaded;
}

// A different account must never see the previous account's draft answers.
useAuth.subscribe((s, prev) => {
  if (s.token !== prev.token) useOnboarding.getState().reset();
});
