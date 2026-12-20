import { computeSnapshot, type UserData } from './finance.js';
import { savingsPlan } from './nemo.js';

/**
 * "Sleep on it": what skipping a purchase would do for the user's savings.
 * The goal is the one they're actively feeding (a monthly top-up), else the one
 * closest to done. "Days closer" divides the amount by their daily saving pace —
 * the goal's own monthly top-up if set, otherwise Nemo's recommended saving.
 */
export interface PauseImpact {
  goal: { id: string; name: string; emoji: string; saved: number; target: number } | null;
  daysCloser: number | null;
  pctOfGoal: number | null; // share of the goal's target this amount covers
  completesGoal: boolean;
  pace: { monthly: number; basis: 'goal' | 'plan' } | null;
}

export function pauseImpact(data: UserData, amount: number, goalId: string | null | undefined, today: Date): PauseImpact {
  const open = data.goals.filter((g) => !g.completed_at && g.saved < g.target);
  const goal =
    (goalId ? open.find((g) => g.id === goalId) : undefined) ??
    [...open].sort((a, b) => Number(!!b.monthly_contribution) - Number(!!a.monthly_contribution) || b.saved / b.target - a.saved / a.target)[0];
  if (!goal) return { goal: null, daysCloser: null, pctOfGoal: null, completesGoal: false, pace: null };

  let pace: PauseImpact['pace'] = null;
  if (goal.monthly_contribution && goal.monthly_contribution > 0) pace = { monthly: goal.monthly_contribution, basis: 'goal' };
  else {
    const plan = savingsPlan(computeSnapshot(data, undefined, today));
    if (plan.available && plan.recommendedSaving > 0) pace = { monthly: plan.recommendedSaving, basis: 'plan' };
  }
  const remaining = goal.target - goal.saved;
  const counted = Math.min(amount, remaining);
  return {
    goal: { id: goal.id, name: goal.name, emoji: goal.emoji, saved: goal.saved, target: goal.target },
    daysCloser: pace ? Math.max(1, Math.round(counted / (pace.monthly / 30))) : null,
    pctOfGoal: goal.target ? counted / goal.target : null,
    completesGoal: amount >= remaining,
    pace,
  };
}
