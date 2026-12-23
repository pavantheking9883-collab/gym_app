'use client';

import React, { useEffect, useState } from 'react';
import { Bell, BellRing, Clock, Droplets, Pencil, Plus, Trash2 } from 'lucide-react';
import { SurfaceCard } from '@gym/ui';
import {
  requestAppNotificationPermission,
  sendImmediateAppNotification,
  syncNativeDailyAlarms,
} from '../lib/native-notifications';
import {
  type TimedReminderItem,
  WATER_REMINDER_DEFAULT,
  ensureHeroPrefix,
  formatTime24To12,
  loadReminders,
  loadWaterReminder,
  saveReminders,
  saveWaterReminder,
} from '../lib/tfci-planner-store';

export function DailyRemindersCard({ allowAdminEdit = false }: { allowAdminEdit?: boolean }) {
  const [reminders, setReminders] = useState<TimedReminderItem[]>([]);
  const [waterCfg, setWaterCfg] = useState(WATER_REMINDER_DEFAULT);
  const [permState, setPermState] = useState<string>('default');
  const [toast, setToast] = useState<string | null>(null);

  // Admin add/edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTime, setDraftTime] = useState('05:30');
  const [draftLabel, setDraftLabel] = useState('');
  const [draftMessage, setDraftMessage] = useState('');

  useEffect(() => {
    const loadedReminders = loadReminders();
    const loadedWater = loadWaterReminder();
    setReminders(loadedReminders);
    setWaterCfg(loadedWater);
    void syncNativeDailyAlarms(loadedReminders, loadedWater);
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermState(Notification.permission);
    }
  }, []);

  // In-app clock watcher: triggers active notifications while app is open
  useEffect(() => {
    if (reminders.length === 0) return;
    let lastMinute = '';
    const id = window.setInterval(() => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const key = `${hh}:${mm}`;
      if (key === lastMinute) return;
      lastMinute = key;

      for (const r of reminders) {
        if (r.enabled && r.time24 === key) {
          void sendImmediateAppNotification(`TFC I GYM · ${r.label}`, r.message);
          setToast(ensureHeroPrefix(r.message));
        }
      }

      if (waterCfg.enabled && now.getMinutes() === 0 && now.getHours() % 2 === 0 && now.getHours() >= 6 && now.getHours() <= 22) {
        void sendImmediateAppNotification('TFC I GYM · Water Reminder', waterCfg.message);
        setToast(ensureHeroPrefix(waterCfg.message));
      }
    }, 20000);
    return () => window.clearInterval(id);
  }, [reminders, waterCfg]);

  async function requestPermission() {
    const res = await requestAppNotificationPermission();
    setPermState(res);
    if (res === 'granted') {
      await syncNativeDailyAlarms(reminders, waterCfg);
      await sendImmediateAppNotification(
        'TFC I GYM Alerts Active',
        'Hey Hero, your daily alarms & reminders are now ON!',
      );
      setToast('Hey Hero, alerts enabled! You will receive timed reminders.');
    }
  }

  function toggleReminder(id: string) {
    const next = reminders.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    setReminders(next);
    saveReminders(next);
    void syncNativeDailyAlarms(next, waterCfg);
  }

  function toggleWater() {
    const next = { ...waterCfg, enabled: !waterCfg.enabled };
    setWaterCfg(next);
    saveWaterReminder(next);
    void syncNativeDailyAlarms(reminders, next);
  }

  function startEdit(item: TimedReminderItem) {
    setEditingId(item.id);
    setDraftTime(item.time24);
    setDraftLabel(item.label);
    setDraftMessage(item.message);
  }

  function handleSaveReminder(e: React.FormEvent) {
    e.preventDefault();
    const cleanedMsg = ensureHeroPrefix(draftMessage);
    if (!draftLabel.trim() || !draftTime) return;
    let next: TimedReminderItem[];
    if (editingId) {
      next = reminders.map((r) =>
        r.id === editingId
          ? {
              ...r,
              time24: draftTime,
              label: draftLabel.trim(),
              message: cleanedMsg,
              editedBy: 'OWNER',
            }
          : r,
      );
    } else {
      next = [
        ...reminders,
        {
          id: `r-${Date.now()}`,
          time24: draftTime,
          label: draftLabel.trim(),
          message: cleanedMsg,
          category: 'CUSTOM',
          enabled: true,
          editedBy: 'OWNER',
        },
      ];
    }
    next.sort((a, b) => a.time24.localeCompare(b.time24));
    setReminders(next);
    saveReminders(next);
    void syncNativeDailyAlarms(next, waterCfg);
    setEditingId(null);
    setDraftLabel('');
    setDraftMessage('');
    setToast('Reminder updated! Messages always start with "Hey Hero,".');
  }

  function deleteReminder(id: string) {
    const next = reminders.filter((r) => r.id !== id);
    setReminders(next);
    saveReminders(next);
    void syncNativeDailyAlarms(next, waterCfg);
  }

  async function sendTestAlert() {
    const sample = reminders.find((r) => r.enabled)?.message ?? waterCfg.message;
    const fired = await sendImmediateAppNotification('TFC I GYM · Daily Reminder', sample);
    setToast(fired ? `Notification sent: ${ensureHeroPrefix(sample)}` : ensureHeroPrefix(sample));
  }

  return (
    <SurfaceCard
      title={allowAdminEdit ? 'Timed Notifications & Alarms (Owner Editor)' : 'Daily Alarms & "Hey Hero" Reminders'}
      subtitle={
        allowAdminEdit
          ? 'Customize the exact message & time for 5 AM wake-up, 5:30 AM pre-workout, 9 AM breakfast & 11 AM fuel'
          : 'Turn your 5 AM alarm & every-2-hour water reminder ON/OFF anytime'
      }
    >
      <div className="space-y-3 text-xs">
        {toast ? (
          <div className="rounded-xl border border-[var(--brand-primary)]/50 bg-[var(--brand-primary)]/10 p-2.5 text-[11px] font-semibold text-[var(--brand-primary)]">
            {toast}
          </div>
        ) : null}

        {/* Notification permission & test button */}
        <div className="flex flex-wrap items-center gap-2">
          {permState !== 'granted' ? (
            <button
              type="button"
              onClick={() => void requestPermission()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3 py-2 text-[11px] font-extrabold text-black"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>Enable Phone Alerts</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300">
              <Bell className="h-3.5 w-3.5" />
              Alerts Active
            </span>
          )}
          <button
            type="button"
            onClick={() => void sendTestAlert()}
            className="rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-primary)]"
          >
            Send Test Alert
          </button>
        </div>

        {/* Every 2-Hour Water Hydration Reminder */}
        <div className="flex items-start justify-between gap-3 rounded-xl border border-sky-500/40 bg-sky-500/10 p-3">
          <div className="space-y-0.5">
            <p className="inline-flex items-center gap-1.5 font-extrabold text-sky-300">
              <Droplets className="h-4 w-4" />
              Water Reminder · Every 2 Hours
            </p>
            <p className="text-[11px] text-neutral-300">{ensureHeroPrefix(waterCfg.message)}</p>
          </div>
          <button
            type="button"
            onClick={toggleWater}
            className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-extrabold ${
              waterCfg.enabled
                ? 'bg-sky-400 text-black'
                : 'border border-white/20 bg-black/40 text-neutral-400'
            }`}
          >
            {waterCfg.enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Timed Reminder List */}
        <div className="space-y-2">
          {reminders.map((r) => (
            <div
              key={r.id}
              className="flex items-start justify-between gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--brand-primary)]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--brand-primary)]">
                    <Clock className="h-3 w-3" />
                    {formatTime24To12(r.time24)}
                  </span>
                  <span className="font-extrabold text-[var(--text-primary)]">{r.label}</span>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {ensureHeroPrefix(r.message)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {allowAdminEdit ? (
                  <>
                    <button
                      type="button"
                      aria-label={`Edit ${r.label}`}
                      onClick={() => startEdit(r)}
                      className="rounded-lg border border-[var(--border-default)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--brand-primary)]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${r.label}`}
                      onClick={() => deleteReminder(r.id)}
                      className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => toggleReminder(r.id)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                    r.enabled
                      ? 'bg-[var(--brand-primary)] text-black'
                      : 'border border-white/20 bg-black/40 text-neutral-400'
                  }`}
                >
                  {r.enabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Owner / Admin Add or Edit Form */}
        {allowAdminEdit ? (
          <form
            onSubmit={handleSaveReminder}
            className="space-y-2.5 rounded-2xl border border-[var(--brand-primary)]/40 bg-black/30 p-3"
          >
            <p className="font-extrabold text-[var(--brand-primary)]">
              {editingId ? 'Edit Timed Notification' : 'Add New Timed Notification'}
            </p>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="time"
                required
                value={draftTime}
                onChange={(e) => setDraftTime(e.target.value)}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-2 text-[11px]"
              />
              <input
                type="text"
                required
                placeholder="Label (e.g. Pre-Workout)"
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                className="col-span-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[11px]"
              />
            </div>
            <textarea
              rows={2}
              required
              placeholder='Message (automatically starts with "Hey Hero,")'
              value={draftMessage}
              onChange={(e) => setDraftMessage(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[11px]"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--brand-primary)] px-3 py-2 text-[11px] font-extrabold text-black"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{editingId ? 'Save Changes' : 'Add Reminder'}</span>
              </button>
              {editingId ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setDraftLabel('');
                    setDraftMessage('');
                  }}
                  className="rounded-xl border border-[var(--border-default)] px-3 py-2 text-[11px] font-bold"
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </form>
        ) : null}

        <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">
          Note: Timed notifications fire automatically while the app is open in your browser.
          Background OS alarms when the app is fully closed require native mobile push setup.
        </p>
      </div>
    </SurfaceCard>
  );
}
