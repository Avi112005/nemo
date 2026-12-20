import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, useAuth } from './api';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 20_000, retry: 1, refetchOnWindowFocus: false } },
});

// ---------------------------------------------------------------- types (mirror the API)

export type Tx = { id: string; date: string; description: string; amount: number; type: 'income' | 'expense'; category: string; source: string };
export type Income = { id: string; label: string; source: string; amount: number; frequency: string; is_primary: boolean };
export type Goal = { id: string; name: string; emoji: string; target: number; saved: number; monthly_contribution: number | null; deadline: string | null; completed_at: string | null };
export type CategoryRow = { category: string; label: string; actual: number; budget: number | null; planned: number | null; share: number; pctOfBudget: number | null };
export type Insight = { id: string; tone: 'good' | 'warn' | 'info'; title: string; body: string; cta?: { label: string; route: string }; ask?: string };

export type Snapshot = {
  month: string;
  monthLabel: string;
  isCurrentMonth: boolean;
  dayOfMonth: number;
  daysInMonth: number;
  daysLeft: number;
  currency: string;
  /** forMonth = actual + pending (regular pay not recorded yet). basis is 'estimate' while anything is pending. */
  income: { stated: number; actual: number; pending: number; forMonth: number; basis: 'actual' | 'estimate' | 'none'; streams: Income[] };
  spent: { actual: number; projected: number | null; previousMonth: number | null; byCategory: CategoryRow[]; cumulative: number[] };
  leftThisMonth: number | null;
  budget: { total: number | null; source: 'custom' | 'categories' | 'plan' | null; left: number | null; dailyAllowance: number | null };
  commitments: { debtRepayment: number; other: number; items: { label: string; amount: number }[]; debtTotal: number };
  savings: { current: number; goalsSaved: number; goalsTarget: number };
  plan: { plannedExpenses: Record<string, number>; plannedTotal: number; surplus: number | null };
  discretionary: number;
  subscriptions: { items: { name: string; amount: number; lastDate: string; count: number }[]; monthly: number };
  goals: Goal[];
  txCount: number;
  months: string[];
  insights: Insight[];
};

export type Profile = {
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
  onboarding?: { completed?: boolean; sections?: Record<string, 'done' | 'skipped' | 'partial'>; mode?: 'manual' | 'voice' };
  notifications?: Record<string, boolean>;
  language?: Language;
};

/** How Nemo replies: mirror the user, always English, or always Hinglish. */
export type Language = 'auto' | 'en' | 'hinglish';

export type PauseImpact = {
  goal: { id: string; name: string; emoji: string; saved: number; target: number } | null;
  daysCloser: number | null;
  pctOfGoal: number | null;
  completesGoal: boolean;
  pace: { monthly: number; basis: 'goal' | 'plan' } | null;
};
export type Pause = {
  id: string;
  item: string;
  amount: number;
  goal_id: string | null;
  message_id: string | null;
  remind_at: string;
  status: 'waiting' | 'skipped' | 'bought';
  decided_at: string | null;
  created_at: string;
  impact: PauseImpact;
};

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  meta?: { mood?: string; cards?: { type: string; data: any }[]; suggestions?: string[]; grounded?: string[]; lang?: 'en' | 'hi' } | null;
  created_at: string;
  pending?: boolean;
};

// ---------------------------------------------------------------- queries

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<{ user: { id: string; email: string; name: string; created_at: string }; profile: Profile }>('/me') });
export const useSnapshot = (month?: string) =>
  useQuery({ queryKey: ['snapshot', month ?? 'default'], queryFn: () => api<Snapshot>(`/snapshot${month ? `?month=${month}` : ''}`) });
export const useNemoHome = () => useQuery({ queryKey: ['nemo-home'], queryFn: () => api<{ greeting: string; mood: string; line: string }>('/nemo/home') });
export const useTransactions = (params: { month?: string; category?: string; type?: string; q?: string; limit?: string } = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
  return useQuery({ queryKey: ['tx', params], queryFn: () => api<Tx[]>(`/transactions${qs ? `?${qs}` : ''}`) });
};
export const useIncomes = () => useQuery({ queryKey: ['incomes'], queryFn: () => api<Income[]>('/incomes') });
export const useGoals = () => useQuery({ queryKey: ['goals'], queryFn: () => api<Goal[]>('/goals') });
export const useBudgets = () => useQuery({ queryKey: ['budgets'], queryFn: () => api<{ category: string; monthly_limit: number }[]>('/budgets') });
export const useConversations = () =>
  useQuery({ queryKey: ['conversations'], queryFn: () => api<{ id: string; title: string; updated_at: string; last_message: string; count: number }[]>('/conversations') });
export const useConversation = (id?: string) =>
  useQuery({ queryKey: ['conversation', id], queryFn: () => api<{ id: string; title: string; messages: ChatMessage[] }>(`/conversations/${id}`), enabled: !!id && id !== 'new' });
export const useStatements = () => useQuery({ queryKey: ['statements'], queryFn: () => api<any[]>('/statements') });
export const usePauses = () => useQuery({ queryKey: ['pauses'], queryFn: () => api<Pause[]>('/pauses') });
export const usePause = (id?: string) => useQuery({ queryKey: ['pause', id], queryFn: () => api<Pause>(`/pauses/${id}`), enabled: !!id });

/** Everything that feeds the dashboard and Nemo's answers. Invalidate after any money change. */
export function invalidateMoney(qc = queryClient) {
  return Promise.all(
    [['snapshot'], ['tx'], ['incomes'], ['goals'], ['budgets'], ['nemo-home'], ['me'], ['pauses'], ['pause']].map((k) => qc.invalidateQueries({ queryKey: k })),
  );
}

export function useMoneyMutation<TVars, TRes = any>(fn: (v: TVars) => Promise<TRes>, opts: { onSuccess?: (r: TRes, v: TVars) => void } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r, v) => {
      await invalidateMoney(qc);
      opts.onSuccess?.(r, v);
    },
  });
}

// Never show one account's cached numbers to another.
useAuth.subscribe((s, prev) => {
  if (s.token !== prev.token) queryClient.clear();
});
