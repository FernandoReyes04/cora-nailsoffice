import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { StatusBar, Style } from '@capacitor/status-bar';
import { parseISO } from 'date-fns';
import { formatTime12h } from './scheduleUtils';
import { registerDeviceToken } from './repository';
import type { Appointment, Client } from '../types';

let initialized = false;
let lastApnsToken: string | null = null;

export function isNativeIOS(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
}

export function getRegisteredApnsToken(): string | null {
  return lastApnsToken;
}

/**
 * Initializes native iOS StatusBar, Local Notifications, and APNs Remote Push registration.
 * Safely no-ops on Web browsers.
 */
export async function initNativeIOS(
  onForegroundPush?: (title: string, body: string) => void
): Promise<void> {
  if (!isNativeIOS() || initialized) return;
  initialized = true;

  // 1. Style iOS Status Bar to match CORA cream background
  try {
    await StatusBar.setStyle({ style: Style.Light });
    await StatusBar.setBackgroundColor({ color: '#FAF6F2' });
  } catch {
    // ignore if unavailable
  }

  // 2. Request Local Notification permissions (works even with free Apple ID)
  try {
    const localPerm = await LocalNotifications.checkPermissions();
    if (localPerm.display !== 'granted') {
      await LocalNotifications.requestPermissions();
    }
  } catch {
    // ignore
  }

  // 3. Request Remote APNs Push Notification permissions & register device token in Supabase
  try {
    await PushNotifications.addListener('registration', async (token) => {
      lastApnsToken = token.value;
      try {
        await registerDeviceToken(token.value, 'iPhone (CORA Nailsoffice)');
      } catch {
        // non-blocking
      }
    });

    await PushNotifications.addListener('registrationError', () => {
      // APNs requires Push Notifications capability + Apple Developer team;
      // Local notifications will still work seamlessly!
    });

    await PushNotifications.addListener('pushNotificationReceived', (notification) => {
      if (onForegroundPush) {
        onForegroundPush(
          notification.title ?? 'CORA — Nailsoffice',
          notification.body ?? 'Tienes una actualización en tu agenda.'
        );
      }
    });

    const pushPerm = await PushNotifications.checkPermissions();
    if (pushPerm.receive === 'prompt') {
      const req = await PushNotifications.requestPermissions();
      if (req.receive === 'granted') {
        await PushNotifications.register();
      }
    } else if (pushPerm.receive === 'granted') {
      await PushNotifications.register();
    }
  } catch {
    // ignore on simulators / free provisioning profiles without APNs capability
  }
}

/**
 * Generates a deterministic positive 32-bit integer notification ID from a string.
 */
function hashNotificationId(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash % 2_000_000_000) + 1;
}

/**
 * Automatically schedules native iOS local notifications 1 hour and 30 minutes
 * before every upcoming non-cancelled appointment.
 */
export async function syncAppointmentReminders(
  appointments: Appointment[],
  clients: Client[]
): Promise<void> {
  if (!isNativeIOS()) return;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    // Clear previously scheduled appointment reminders so edits/deletions stay accurate
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    const clientMap = new Map(clients.map((c) => [c.id, c]));
    const nowMs = Date.now();
    const toSchedule: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];

    for (const appt of appointments) {
      if (appt.status === 'cancelled' || appt.status === 'completed') continue;

      const [hh, mm] = appt.startTime.split(':').map(Number);
      const apptDate = parseISO(appt.date);
      apptDate.setHours(hh || 0, mm || 0, 0, 0);
      const apptMs = apptDate.getTime();
      if (Number.isNaN(apptMs) || apptMs <= nowMs) continue;

      const clientName = clientMap.get(appt.clientId)?.name ?? 'Clienta';
      const time12 = formatTime12h(appt.startTime);

      // 1 hour before
      const oneHourBefore = apptMs - 60 * 60 * 1000;
      if (oneHourBefore > nowMs) {
        toSchedule.push({
          id: hashNotificationId(`${appt.id}-60m`),
          title: `Cita en 1 hora · ${clientName}`,
          body: `${appt.nailTypeName} a las ${time12}.`,
          schedule: { at: new Date(oneHourBefore) },
          sound: 'default',
          extra: { appointmentId: appt.id },
        });
      }

      // 30 minutes before
      const thirtyMinBefore = apptMs - 30 * 60 * 1000;
      if (thirtyMinBefore > nowMs) {
        toSchedule.push({
          id: hashNotificationId(`${appt.id}-30m`),
          title: `Cita en 30 min · ${clientName}`,
          body: `Prepara tu mesa para ${appt.nailTypeName} a las ${time12}.`,
          schedule: { at: new Date(thirtyMinBefore) },
          sound: 'default',
          extra: { appointmentId: appt.id },
        });
      }
    }

    // iOS allows up to 64 pending local notifications at once
    const sorted = toSchedule
      .sort(
        (a, b) =>
          (a.schedule?.at?.getTime() ?? 0) - (b.schedule?.at?.getTime() ?? 0)
      )
      .slice(0, 60);

    if (sorted.length > 0) {
      await LocalNotifications.schedule({ notifications: sorted });
    }
  } catch {
    // non-blocking
  }
}

export async function sendTestLocalNotification(): Promise<boolean> {
  if (!isNativeIOS()) return false;
  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') return false;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: hashNotificationId(`test-${Date.now()}`),
          title: 'CORA — Nailsoffice ✨',
          body: 'Las notificaciones en tu iPhone están activas y listas.',
          schedule: { at: new Date(Date.now() + 3000) },
          sound: 'default',
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}
