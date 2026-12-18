import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

/**
 * Local, scheduled notifications: they fire even when the app is closed and
 * deep-link to the right screen when tapped (data.url → expo-router).
 */

export const NOTIF_TYPES = [
  { key: 'budget', title: 'Monthly budget reminder', body: 'On the 1st, a nudge to set up the month.' },
  { key: 'goals', title: 'Savings goal check-in', body: 'Sunday evening progress on your goals.' },
  { key: 'limits', title: 'Spending limit alerts', body: 'When a category reaches 80% and 100% of its budget.' },
  { key: 'summary', title: 'Monthly summary', body: 'Your month in review, near month end.' },
  { key: 'daily', title: 'Daily log reminder', body: 'A gentle 9 pm reminder to log today’s spending.' },
] as const;

export const DEFAULT_PREFS: Record<string, boolean> = { budget: true, goals: true, limits: true, summary: true, daily: false };
const supported = Platform.OS !== 'web';
// Picked once at module load, so the hook call order never changes between renders.
const useLastResponse: () => Notifications.NotificationResponse | null | undefined = supported ? Notifications.useLastNotificationResponse : () => null;

if (supported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

export async function ensureChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('nemo', {
      name: 'Nemo reminders',
      importance: Notifications.AndroidImportance.HIGH, // eslint-disable-line import/namespace -- re-exported via export *; tsc resolves it
      lightColor: '#4FD8C4',
      vibrationPattern: [0, 120, 80, 120],
    });
  }
}

export async function getPermission(ask = false): Promise<'granted' | 'denied' | 'undetermined' | 'unsupported'> {
  if (!supported) return 'unsupported';
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return 'granted';
  if (!ask) return cur.canAskAgain ? 'undetermined' : 'denied';
  const r = await Notifications.requestPermissionsAsync();
  return r.granted ? 'granted' : 'denied';
}

const ID = (k: string) => `nemo-${k}`;

export async function scheduleReminders(prefs: Record<string, boolean>, ctx: { name?: string; topGoal?: string } = {}) {
  if (!supported) return;
  if ((await getPermission()) !== 'granted') return;
  await ensureChannel();
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter((n) => n.identifier.startsWith('nemo-')).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  const name = ctx.name ? `${ctx.name}, ` : '';
  const T = Notifications.SchedulableTriggerInputTypes;
  const jobs: Promise<string>[] = [];
  if (prefs.budget)
    jobs.push(
      Notifications.scheduleNotificationAsync({
        identifier: ID('budget'),
        content: { title: 'New month, fresh start 🌱', body: `${name}take 30 seconds with Nemo to set this month’s budget.`, data: { url: '/plan' } },
        trigger: { type: T.MONTHLY, day: 1, hour: 9, minute: 0, channelId: 'nemo' },
      }),
    );
  if (prefs.goals)
    jobs.push(
      Notifications.scheduleNotificationAsync({
        identifier: ID('goals'),
        content: { title: ctx.topGoal ? `How’s ${ctx.topGoal} going?` : 'Savings check-in 🫙', body: 'A small top-up this week keeps your goal on track.', data: { url: '/plan' } },
        trigger: { type: T.WEEKLY, weekday: 1, hour: 18, minute: 0, channelId: 'nemo' },
      }),
    );
  if (prefs.summary)
    jobs.push(
      Notifications.scheduleNotificationAsync({
        identifier: ID('summary'),
        content: { title: 'Your month in review is ready', body: 'See where your money went and what to tweak next month.', data: { url: '/summary' } },
        trigger: { type: T.MONTHLY, day: 28, hour: 20, minute: 0, channelId: 'nemo' },
      }),
    );
  if (prefs.daily)
    jobs.push(
      Notifications.scheduleNotificationAsync({
        identifier: ID('daily'),
        content: { title: 'Anything to log today?', body: 'Quick add takes 5 seconds — Nemo does the maths.', data: { url: '/tx/new' } },
        trigger: { type: T.DAILY, hour: 21, minute: 0, channelId: 'nemo' },
      }),
    );
  await Promise.all(jobs);
}

/** Immediate alert, e.g. when an expense pushes a category past its budget. */
export async function notifyNow(title: string, body: string, url: string) {
  if (!supported || (await getPermission()) !== 'granted') return false;
  await ensureChannel();
  await Notifications.scheduleNotificationAsync({ content: { title, body, data: { url } }, trigger: null });
  return true;
}

/** Route taps on notifications (including ones that launched the app). */
export function useNotificationRouting(enabled: boolean) {
  const last = useLastResponse();
  useEffect(() => {
    if (!enabled || !last) return;
    const url = last.notification.request.content.data?.url;
    if (typeof url === 'string') setTimeout(() => router.push(url as any), 50);
  }, [enabled, last]);
}
