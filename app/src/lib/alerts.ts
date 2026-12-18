import { api } from './api';
import { notifyNow } from './notifications';
import { toast } from '@/components/ui';
import { money } from './format';
import { cat } from '@/theme';
import type { Snapshot } from './queries';

/**
 * After an expense is saved, check whether it pushed its category past 80% or
 * 100% of the budget. Shows an in-app toast and, if enabled, a system alert
 * that deep-links to that category.
 */
export async function checkSpendingLimits(category: string, before: Snapshot | undefined, limitsOn = true) {
  try {
    const after = await api<Snapshot>('/snapshot');
    const row = after.spent.byCategory.find((r) => r.category === category);
    if (!row?.budget) return;
    const prev = before?.spent.byCategory.find((r) => r.category === category)?.actual ?? 0;
    const pBefore = prev / row.budget;
    const pAfter = row.actual / row.budget;
    const label = cat(category).label;
    let title: string | null = null;
    let body = '';
    if (pBefore < 1 && pAfter >= 1) {
      title = `${label} is over budget`;
      body = `${money(row.actual)} spent of ${money(row.budget)}. Nemo can help you rebalance.`;
    } else if (pBefore < 0.8 && pAfter >= 0.8) {
      title = `${label} is at ${Math.round(pAfter * 100)}% of budget`;
      body = `${money(row.budget - row.actual)} left for the rest of the month.`;
    }
    if (!title) return;
    toast({ title, body, tone: 'warn' });
    if (limitsOn) await notifyNow(title, body, `/money?category=${category}`);
  } catch {}
}
