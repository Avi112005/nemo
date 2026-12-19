import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { ensureChannel, getPermission } from './notifications';
import { money } from './format';
import type { Pause } from './queries';

/**
 * "Sleep on it": park a purchase, get a nudge later that shows what skipping it
 * would do for a savings goal. The nudge is a local notification, so it arrives
 * with the app closed and opens the decision screen.
 */

export type RemindOption = { key: string; label: string; sub: string; at: () => Date };

const at8pm = (daysAhead: number) => {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(20, 0, 0, 0);
  return d;
};

export function remindOptions(isDemo: boolean): RemindOption[] {
  const in3 = at8pm(3);
  const opts: RemindOption[] = [
    { key: 'tomorrow', label: 'Tomorrow', sub: '8 pm', at: () => at8pm(1) },
    { key: '3days', label: 'In 3 days', sub: in3.toLocaleDateString('en-IN', { weekday: 'short' }), at: () => at8pm(3) },
  ];
  // The sample account gets a short fuse so the whole loop can be shown live.
  if (isDemo) opts.unshift({ key: 'demo', label: 'In 30 sec', sub: 'demo', at: () => new Date(Date.now() + 30_000) });
  return opts;
}

export function pauseNudge(p: Pause) {
  const g = p.impact.goal;
  const title = `Still want the ${p.item}? 🌙`;
  const body = !g
    ? `You slept on it. Tap to decide — no wrong answer.`
    : p.impact.completesGoal
      ? `Skipping it fills your ${g.emoji} ${g.name} jar completely. Tap to decide.`
      : p.impact.daysCloser
        ? `Skipping it puts ${money(p.amount)} in ${g.emoji} ${g.name} — ${p.impact.daysCloser} day${p.impact.daysCloser === 1 ? '' : 's'} closer.`
        : `Skipping it puts ${money(p.amount)} in ${g.emoji} ${g.name}. Tap to decide.`;
  return { title, body };
}

/** Returns false when the reminder can't be scheduled (web, or notifications off). */
export async function schedulePauseReminder(p: Pause): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  let perm = await getPermission();
  if (perm === 'undetermined') perm = await getPermission(true);
  if (perm !== 'granted') return false;
  await ensureChannel();
  const { title, body } = pauseNudge(p);
  await Notifications.scheduleNotificationAsync({
    identifier: `pause-${p.id}`,
    content: { title, body, data: { url: `/pause/${p.id}` } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.remind_at), channelId: 'nemo' },
  });
  return true;
}

export async function cancelPauseReminder(id: string) {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(`pause-${id}`);
  } catch {}
}

/** "in 18h", "in 2 days", "now" — for the countdown on paused items. */
export function untilLabel(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'now';
  const min = Math.round(ms / 60000);
  if (min < 1) return `in ${Math.max(1, Math.round(ms / 1000))}s`;
  if (min < 60) return `in ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `in ${h}h`;
  const d = Math.round(h / 24);
  return `in ${d} day${d === 1 ? '' : 's'}`;
}

export function sinceLabel(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.round(ms / 60000);
  if (min < 2) return 'just now';
  if (min < 60) return `${min} minutes ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
