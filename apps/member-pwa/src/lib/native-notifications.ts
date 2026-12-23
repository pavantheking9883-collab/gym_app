'use client';

import {
  type TimedReminderItem,
  ensureHeroPrefix,
} from './tfci-planner-store';

interface CapacitorLocalNotificationsPlugin {
  requestPermissions: () => Promise<{ display: string }>;
  schedule: (opts: {
    notifications: Array<{
      id: number;
      title: string;
      body: string;
      largeBody?: string;
      summaryText?: string;
      schedule: {
        on?: { hour: number; minute: number };
        repeats?: boolean;
        at?: Date;
        allowWhileIdle?: boolean;
      };
    }>;
  }) => Promise<unknown>;
  cancel: (opts: { notifications: Array<{ id: number }> }) => Promise<unknown>;
  getPending: () => Promise<{ notifications: Array<{ id: number }> }>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    LocalNotifications?: CapacitorLocalNotificationsPlugin;
  };
}

function getNativePlugin(): CapacitorLocalNotificationsPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.Plugins?.LocalNotifications) return null;
  return cap.Plugins.LocalNotifications;
}

export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return Boolean(cap?.isNativePlatform?.() || cap?.Plugins?.LocalNotifications);
}

export async function requestAppNotificationPermission(): Promise<'granted' | 'denied' | 'default'> {
  const native = getNativePlugin();
  if (native) {
    try {
      const res = await native.requestPermissions();
      return res.display === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }
  if (typeof window !== 'undefined' && 'Notification' in window) {
    return Notification.requestPermission();
  }
  return 'denied';
}

export async function sendImmediateAppNotification(title: string, body: string): Promise<boolean> {
  const text = ensureHeroPrefix(body);
  const native = getNativePlugin();
  if (native) {
    try {
      await native.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 1000000) + 100,
            title,
            body: text,
            largeBody: text,
            summaryText: 'TFC I GYM',
            schedule: { at: new Date(Date.now() + 800), allowWhileIdle: true },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready.catch(() => null);
        if (reg && 'showNotification' in reg) {
          await reg.showNotification(title, { body: text, icon: '/images/app-logo.png' });
          return true;
        }
      }
      new Notification(title, { body: text, icon: '/images/app-logo.png' });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Inside the native Android APK (Capacitor), cancels previous alarms and schedules
 * real repeating OS notifications for every enabled reminder + every 2-hour water alerts.
 */
export async function syncNativeDailyAlarms(
  reminders: TimedReminderItem[],
  waterReminder: { enabled: boolean; message: string },
): Promise<boolean> {
  const native = getNativePlugin();
  if (!native) return false;
  try {
    const pending = await native.getPending().catch(() => ({ notifications: [] }));
    if (pending.notifications.length > 0) {
      await native.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    const notifications: Array<{
      id: number;
      title: string;
      body: string;
      largeBody?: string;
      summaryText?: string;
      schedule: { on: { hour: number; minute: number }; repeats: boolean; allowWhileIdle: boolean };
    }> = [];

    let nextId = 1000;
    for (const r of reminders) {
      if (!r.enabled) continue;
      const [hStr, mStr] = r.time24.split(':');
      const hour = Number(hStr);
      const minute = Number(mStr);
      if (Number.isNaN(hour) || Number.isNaN(minute)) continue;
      const fullText = ensureHeroPrefix(r.message);
      notifications.push({
        id: nextId++,
        title: `TFC I GYM · ${r.label}`,
        body: fullText,
        largeBody: fullText,
        summaryText: 'TFC I GYM',
        schedule: { on: { hour, minute }, repeats: true, allowWhileIdle: true },
      });
    }

    if (waterReminder.enabled) {
      const waterText = ensureHeroPrefix(waterReminder.message);
      for (const hour of [8, 10, 12, 14, 16, 18, 20]) {
        notifications.push({
          id: 2000 + hour,
          title: 'TFC I GYM · Water Reminder',
          body: waterText,
          largeBody: waterText,
          summaryText: 'TFC I GYM',
          schedule: { on: { hour, minute: 0 }, repeats: true, allowWhileIdle: true },
        });
      }
    }

    if (notifications.length > 0) {
      await native.schedule({ notifications });
    }
    return true;
  } catch {
    return false;
  }
}
