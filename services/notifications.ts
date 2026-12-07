import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import type { ApiSchedule } from '@/lib/api/types';
import type { AppData, AppSettings } from '@/types/models';
import { formatManilaTime, manilaDateKey, manilaInstant } from '@/utils/manila';
import { planNotifications, planSignature } from '@/utils/notificationPlan';

const CHANNEL_ID = 'dose-reminders';

export type NotificationPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export interface NotificationSyncResult {
  permission: NotificationPermission;
  scheduled: number;
  lastReminderAt: Date | null;
}

export interface DoseNotificationData {
  kind: 'dose' | 'follow_up';
  occurrenceKey: string;
}

const isSupported = Platform.OS !== 'web';
let lastSignature: string | null = null;
let queue: Promise<unknown> = Promise.resolve();
/** Which data drives reminders: the offline demo plan, or schedules from the Yakap server. */
let source: 'demo' | 'live' = 'demo';

export function setReminderSource(next: 'demo' | 'live') {
  if (next !== source) lastSignature = null;
  source = next;
}

export async function configureNotifications() {
  if (!isSupported) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Medication reminders',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#327F72',
    });
  }
}

export async function getNotificationPermission(): Promise<NotificationPermission> {
  if (!isSupported) return 'unsupported';
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!isSupported) return 'unsupported';
  const { status } = await Notifications.requestPermissionsAsync();
  return status;
}

export const openDeviceSettings = () => Linking.openSettings();

async function applyPlan(data: AppData, force: boolean): Promise<NotificationSyncResult> {
  const permission = await getNotificationPermission();
  if (permission !== 'granted') return { permission, scheduled: 0, lastReminderAt: null };
  // In live mode the server's schedules drive reminders, so the demo plan must not replace them.
  if (source === 'live') return { permission, scheduled: liveScheduled, lastReminderAt: null };

  const plan = planNotifications(data, new Date());
  const lastReminderAt = plan.at(-1)?.at ?? null;
  const signature = planSignature(plan);
  if (!force && signature === lastSignature) {
    return { permission, scheduled: plan.length, lastReminderAt };
  }

  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const item of plan) {
    const payload: DoseNotificationData = { kind: item.kind, occurrenceKey: item.occurrenceKey };
    await Notifications.scheduleNotificationAsync({
      content: { title: item.title, body: item.body, sound: true, data: { ...payload } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: item.at,
        channelId: CHANNEL_ID,
      },
    });
  }
  lastSignature = signature;
  return { permission, scheduled: plan.length, lastReminderAt };
}

/** Rebuilds pending reminders. Calls run one at a time so overlapping edits cannot interleave. */
export function syncDoseNotifications(data: AppData, force = false): Promise<NotificationSyncResult> {
  const run = queue.then(() => applyPlan(data, force));
  queue = run.catch(() => undefined);
  return run;
}

let liveScheduled = 0;

/**
 * Live mode: one daily reminder per server schedule. The bear itself plays reminders, so
 * these are a backup on the caregiver's phone. They follow real time, not the demo clock.
 */
async function applyLivePlan(input: {
  schedules: ApiSchedule[];
  patientName: string;
  away: boolean;
  settings: AppSettings;
}): Promise<NotificationSyncResult> {
  const permission = await getNotificationPermission();
  if (permission !== 'granted') return { permission, scheduled: 0, lastReminderAt: null };

  const enabled = input.settings.notificationsEnabled && !input.away;
  const todayKey = manilaDateKey(new Date());
  const plan = enabled
    ? input.schedules.map((schedule) => {
        // Manila time converted to this phone's clock, in case the phone is set to another time zone.
        const instant = manilaInstant(todayKey, schedule.timeOfDay);
        const subject = input.settings.showMedicationNameInNotifications ? schedule.label : 'medicine';
        return {
          scheduleId: schedule.id,
          hour: instant.getHours(),
          minute: instant.getMinutes(),
          title: `Time for ${input.patientName}'s ${subject}`,
          body: `${input.settings.showMedicationNameInNotifications && schedule.pillNote ? `${schedule.pillNote} · ` : ''}${formatManilaTime(instant)}. The bear will remind ${input.patientName} too.`,
        };
      })
    : [];
  const signature = ['live', ...plan.map((item) => `${item.scheduleId}|${item.hour}:${item.minute}|${item.title}|${item.body}`)].join(
    '\n',
  );
  if (signature === lastSignature) return { permission, scheduled: plan.length, lastReminderAt: null };

  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const item of plan) {
    const payload: DoseNotificationData = { kind: 'dose', occurrenceKey: `live:${item.scheduleId}` };
    await Notifications.scheduleNotificationAsync({
      content: { title: item.title, body: item.body, sound: true, data: { ...payload } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: item.hour,
        minute: item.minute,
        channelId: CHANNEL_ID,
      },
    });
  }
  lastSignature = signature;
  liveScheduled = plan.length;
  return { permission, scheduled: plan.length, lastReminderAt: null };
}

export function syncLiveReminders(input: Parameters<typeof applyLivePlan>[0]): Promise<NotificationSyncResult> {
  if (!isSupported) return Promise.resolve({ permission: 'unsupported', scheduled: 0, lastReminderAt: null });
  const run = queue.then(() => applyLivePlan(input));
  queue = run.catch(() => undefined);
  return run;
}

/** Sends one harmless notification shortly, so a caregiver can check that reminders work. */
export async function sendTestNotification(): Promise<NotificationPermission> {
  const permission = await getNotificationPermission();
  if (permission !== 'granted') return permission;
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Yakap Bear test', body: 'Reminders are working on this phone.', sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CHANNEL_ID },
  });
  return permission;
}

export async function cancelAllDoseNotifications() {
  if (!isSupported) return;
  lastSignature = null;
  liveScheduled = 0;
  await Notifications.cancelAllScheduledNotificationsAsync();
}

function readPayload(notification: Notifications.Notification): DoseNotificationData | null {
  const data = notification.request.content.data as Partial<DoseNotificationData> | undefined;
  if (!data?.occurrenceKey || !data.kind) return null;
  return { kind: data.kind, occurrenceKey: data.occurrenceKey };
}

/** Subscribes to reminders being tapped or arriving while the app is open. */
export function subscribeToDoseNotifications(handlers: {
  onOpened: (payload: DoseNotificationData) => void;
  onReceived: (payload: DoseNotificationData) => void;
}): () => void {
  if (!isSupported) return () => undefined;

  const opened = Notifications.addNotificationResponseReceivedListener((response) => {
    const payload = readPayload(response.notification);
    if (payload) handlers.onOpened(payload);
  });
  const received = Notifications.addNotificationReceivedListener((notification) => {
    const payload = readPayload(notification);
    if (payload) handlers.onReceived(payload);
  });

  Notifications.getLastNotificationResponseAsync()
    .then((response) => {
      const payload = response ? readPayload(response.notification) : null;
      if (payload) {
        handlers.onOpened(payload);
        return Notifications.clearLastNotificationResponseAsync();
      }
      return undefined;
    })
    .catch(() => undefined);

  return () => {
    opened.remove();
    received.remove();
  };
}
