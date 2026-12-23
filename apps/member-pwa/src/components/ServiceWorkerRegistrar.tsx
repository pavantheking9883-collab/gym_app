'use client';

import React, { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import {
  isNativeApp,
  requestAppNotificationPermission,
  sendImmediateAppNotification,
  syncNativeDailyAlarms,
} from '../lib/native-notifications';
import { loadReminders, loadWaterReminder } from '../lib/tfci-planner-store';

export function ServiceWorkerRegistrar() {
  const [showNotifPrompt, setShowNotifPrompt] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Registration failures are non-fatal in unsupported/private browsing modes
      });
    }

    // Always sync native Android alarms on launch if running inside the APK
    if (isNativeApp()) {
      void syncNativeDailyAlarms(loadReminders(), loadWaterReminder());
    }

    if (typeof window === 'undefined') return;
    if (!isNativeApp() && (!('Notification' in window) || Notification.permission !== 'default')) {
      return;
    }

    try {
      if (window.sessionStorage.getItem('tfci_notif_dismissed') === '1') return;
      if (isNativeApp() && window.localStorage.getItem('tfci_notif_granted') === '1') return;
    } catch {
      // Ignore storage errors
    }

    const timer = window.setTimeout(() => {
      setShowNotifPrompt(true);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, []);

  async function handleAllowNotifications() {
    setShowNotifPrompt(false);
    try {
      const result = await requestAppNotificationPermission();
      if (result === 'granted') {
        try {
          window.localStorage.setItem('tfci_notif_granted', '1');
        } catch {
          // Ignore storage errors
        }
        await syncNativeDailyAlarms(loadReminders(), loadWaterReminder());
        await sendImmediateAppNotification(
          'TFC I GYM Alerts Active',
          "Hey Hero, notifications are ON! You'll get your 5:00 AM wake-up, meal & water reminders.",
        );
      }
    } catch {
      // Ignore permission dialog errors on unsupported browsers
    }
  }

  function handleDismiss() {
    setShowNotifPrompt(false);
    try {
      window.sessionStorage.setItem('tfci_notif_dismissed', '1');
    } catch {
      // Ignore
    }
  }

  if (!showNotifPrompt) return null;

  return (
    <div
      role="dialog"
      aria-label="Enable notifications"
      className="fixed left-3 right-3 top-3 z-[60] mx-auto max-w-md rounded-2xl border border-[var(--brand-primary)]/60 bg-black/95 p-3.5 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
          <BellRing className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-extrabold text-white">Enable Gym Alerts</p>
          <p className="text-[11px] leading-snug text-neutral-300">
            Allow notifications for &ldquo;Hey Hero&rdquo; 5:00 AM wake-up, meal &amp; water
            reminders.
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleAllowNotifications()}
              className="rounded-xl bg-[var(--brand-primary)] px-3.5 py-1.5 text-[11px] font-extrabold text-black"
            >
              Allow Notifications
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="rounded-xl border border-white/20 px-3 py-1.5 text-[11px] font-bold text-neutral-300"
            >
              Later
            </button>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={handleDismiss}
          className="text-neutral-400 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function clearPwaCachesOnLogout(): void {
  if (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    navigator.serviceWorker.controller
  ) {
    navigator.serviceWorker.controller.postMessage({ type: 'LOGOUT_CLEAR_CACHES' });
  }
}
