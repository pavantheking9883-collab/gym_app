'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { GymApiClient } from '@gym/api-client';
import type {
  TrainerAssignedMemberDto,
  WorkoutCalendarResponseDto,
  WorkoutMode,
  WorkoutPlanSummaryDto,
  WorkoutRecurrenceFrequency,
  WorkoutScheduleDto,
  WorkoutScheduleStatus,
  WorkoutScheduleType,
} from '@gym/types';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from './AuthSessionProvider';

function getTodayIst(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function shiftDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate(),
  ).padStart(2, '0')}`;
}

function shiftMonth(iso: string, deltaMonths: number): string {
  const [y, m] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

export function WorkoutSchedulePlannerWorkspace({
  roleScope,
}: {
  roleScope: 'member' | 'trainer' | 'admin' | 'owner';
}) {
  const { session, apiBaseUrl, locale } = useAuthSession();
  const api = useMemo(
    () =>
      new GymApiClient({
        baseUrl: apiBaseUrl,
        getLocale: () => locale,
        getAccessToken: () => session.accessToken,
      }),
    [apiBaseUrl, locale, session.accessToken],
  );

  const canManage =
    roleScope !== 'member' && session.permissions.includes('workout:assign');

  const [view, setView] = useState<'day' | 'week' | 'month'>('week');
  const [anchorDate, setAnchorDate] = useState<string>(() => getTodayIst());
  const [filterType, setFilterType] = useState<WorkoutScheduleType | ''>('');
  const [filterMode, setFilterMode] = useState<WorkoutMode | ''>('');
  const [filterStatus, setFilterStatus] = useState<WorkoutScheduleStatus | ''>('');

  const [calendar, setCalendar] = useState<WorkoutCalendarResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Schedule creation state
  const [showCreate, setShowCreate] = useState(false);
  const [plans, setPlans] = useState<WorkoutPlanSummaryDto[]>([]);
  const [members, setMembers] = useState<TrainerAssignedMemberDto[]>([]);
  const [title, setTitle] = useState('');
  const [scheduleType, setScheduleType] = useState<WorkoutScheduleType>('SINGLE');
  const [mode, setMode] = useState<WorkoutMode>('STRENGTH');
  const [scheduledDate, setScheduledDate] = useState(() => getTodayIst());
  const [startTime, setStartTime] = useState('06:00');
  const [components, setComponents] = useState<
    Array<{ workoutPlanId: string; durationMinutes: number }>
  >([{ workoutPlanId: '', durationMinutes: 45 }]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [recurrenceFrequency, setRecurrenceFrequency] =
    useState<WorkoutRecurrenceFrequency>('NONE');
  const [recurrenceCount, setRecurrenceCount] = useState('4');
  const [saving, setSaving] = useState(false);

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<WorkoutScheduleDto | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const loadCalendar = useCallback(async () => {
    if (!session.accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getWorkoutCalendar({
        view,
        date: anchorDate,
        ...(filterType ? { scheduleType: filterType } : {}),
        ...(filterMode ? { mode: filterMode } : {}),
        ...(filterStatus ? { status: filterStatus } : {}),
      });
      setCalendar(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workout schedule.');
    } finally {
      setLoading(false);
    }
  }, [api, session.accessToken, view, anchorDate, filterType, filterMode, filterStatus]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  useEffect(() => {
    if (!canManage || !session.accessToken) return;
    Promise.all([
      api.listWorkoutPlans({ status: 'PUBLISHED', pageSize: 50 }),
      api.listWorkoutTrainerMembers(),
    ])
      .then(([planRes, memberRows]) => {
        setPlans(planRes.items);
        setMembers(memberRows);
      })
      .catch(() => {
        // Non-fatal; errors surface if form is submitted
      });
  }, [api, canManage, session.accessToken]);

  function navigate(direction: -1 | 1) {
    if (view === 'day') setAnchorDate((d) => shiftDate(d, direction));
    else if (view === 'week') setAnchorDate((d) => shiftDate(d, direction * 7));
    else setAnchorDate((d) => shiftMonth(d, direction));
  }

  function addComponent() {
    setComponents((prev) => [...prev, { workoutPlanId: '', durationMinutes: 30 }]);
    setScheduleType('COMBINATION');
  }

  function removeComponent(idx: number) {
    setComponents((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length < 2) setScheduleType('SINGLE');
      return next.length > 0 ? next : [{ workoutPlanId: '', durationMinutes: 45 }];
    });
  }

  function toggleMember(memberId: string) {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId],
    );
  }

  async function handleCreateSchedule(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const cleaned = components.filter((c) => c.workoutPlanId);
    if (scheduleType === 'SINGLE' && cleaned.length !== 1) {
      setError('Please select exactly 1 published workout plan for a Single schedule.');
      return;
    }
    if (scheduleType === 'COMBINATION' && cleaned.length < 2) {
      setError('Please select at least 2 distinct published plans for a Combination schedule.');
      return;
    }
    if (selectedMemberIds.length === 0) {
      setError('Please assign at least one member.');
      return;
    }

    const totalDuration = cleaned.reduce((s, c) => s + Number(c.durationMinutes || 30), 0);
    setSaving(true);
    try {
      const res = await api.createWorkoutSchedule({
        title: title.trim(),
        scheduleType,
        mode,
        scheduledDate,
        startTime,
        durationMinutes: totalDuration,
        components: cleaned.map((c, idx) => ({
          workoutPlanId: c.workoutPlanId,
          durationMinutes: Number(c.durationMinutes || 30),
          ordering: idx + 1,
        })),
        memberIds: selectedMemberIds,
        recurrenceFrequency,
        ...(recurrenceFrequency !== 'NONE'
          ? { recurrenceCount: Math.max(1, Math.min(60, Number(recurrenceCount) || 4)) }
          : {}),
      });
      setFeedback(`Created ${res.created.length} scheduled workout(s).`);
      setTitle('');
      setShowCreate(false);
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workout schedule.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setError(null);
    try {
      await api.cancelWorkoutSchedule(cancelTarget.id, cancelReason.trim());
      setFeedback(`Cancelled "${cancelTarget.title}".`);
      setCancelTarget(null);
      setCancelReason('');
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel workout schedule.');
    }
  }

  const totalComboMinutes = components.reduce((s, c) => s + Number(c.durationMinutes || 0), 0);

  return (
    <div className="space-y-4">
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300"
        >
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300"
        >
          {feedback}
        </div>
      ) : null}

      {/* Top Controls: Day / Week / Month + Prev / Today / Next */}
      <SurfaceCard
        title="Workout Schedule Planner"
        subtitle="Asia/Kolkata timezone · Single & Combination workouts"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-1">
            {(['day', 'week', 'month'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`rounded-lg px-3 py-1.5 font-extrabold uppercase ${
                  view === v ? 'bg-[var(--brand-primary)] text-black' : 'text-[var(--text-secondary)]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous"
              onClick={() => navigate(-1)}
              className="rounded-lg border border-[var(--border-default)] p-2 hover:border-[var(--brand-primary)]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(getTodayIst())}
              className="rounded-lg border border-[var(--border-default)] px-3 py-1.5 font-bold hover:border-[var(--brand-primary)]"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next"
              onClick={() => navigate(1)}
              className="rounded-lg border border-[var(--border-default)] p-2 hover:border-[var(--brand-primary)]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {canManage ? (
            <button
              type="button"
              onClick={() => setShowCreate((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 py-2 font-extrabold text-black"
            >
              <Plus className="h-4 w-4" />
              <span>{showCreate ? 'Close Form' : 'New Schedule'}</span>
            </button>
          ) : null}
        </div>

        {/* Filters */}
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <select
            aria-label="Filter by schedule type"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as WorkoutScheduleType | '')}
            className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
          >
            <option value="">All Types</option>
            <option value="SINGLE">Single</option>
            <option value="COMBINATION">Combination</option>
          </select>
          <select
            aria-label="Filter by workout mode"
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value as WorkoutMode | '')}
            className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
          >
            <option value="">All Modes</option>
            <option value="STRENGTH">Strength</option>
            <option value="RECOVERY">Recovery</option>
          </select>
          <select
            aria-label="Filter by status"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as WorkoutScheduleStatus | '')}
            className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
          >
            <option value="">All Statuses</option>
            <option value="SCHEDULED">Scheduled</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          {calendar ? (
            <span className="ml-auto self-center font-mono text-[11px] text-[var(--text-secondary)]">
              {calendar.startDate} → {calendar.endDate}
            </span>
          ) : null}
        </div>
      </SurfaceCard>

      {/* Schedule Creation Form (Trainer / Admin / Owner) */}
      {canManage && showCreate ? (
        <SurfaceCard
          title="Schedule Single or Combination Workout"
          subtitle="Uses only PUBLISHED workout plans & gym-scoped members"
        >
          <form onSubmit={(e) => void handleCreateSchedule(e)} className="space-y-3 text-xs">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                required
                minLength={2}
                placeholder="Title (e.g. Monday Chest + Triceps)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={scheduleType}
                  onChange={(e) => setScheduleType(e.target.value as WorkoutScheduleType)}
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2"
                >
                  <option value="SINGLE">Single</option>
                  <option value="COMBINATION">Combination</option>
                </select>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as WorkoutMode)}
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2"
                >
                  <option value="STRENGTH">Strength</option>
                  <option value="RECOVERY">Recovery</option>
                </select>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-4">
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2"
              />
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2"
              />
              <select
                value={recurrenceFrequency}
                onChange={(e) =>
                  setRecurrenceFrequency(e.target.value as WorkoutRecurrenceFrequency)
                }
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2"
              >
                <option value="NONE">One-Time</option>
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
              {recurrenceFrequency !== 'NONE' ? (
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={recurrenceCount}
                  onChange={(e) => setRecurrenceCount(e.target.value)}
                  placeholder="Occurrences"
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2"
                />
              ) : null}
            </div>

            {/* Ordered Plan Components */}
            <div className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
              <div className="flex items-center justify-between">
                <p className="font-bold text-[var(--brand-primary)]">
                  Workout Components · Total {totalComboMinutes} min
                </p>
                <button
                  type="button"
                  onClick={addComponent}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--brand-primary)]/40 px-2.5 py-1 font-bold text-[var(--brand-primary)]"
                >
                  <Plus className="h-3 w-3" />
                  Add Plan
                </button>
              </div>
              {components.map((comp, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                    #{idx + 1}
                  </span>
                  <select
                    required
                    value={comp.workoutPlanId}
                    onChange={(e) =>
                      setComponents((prev) =>
                        prev.map((c, i) =>
                          i === idx ? { ...c, workoutPlanId: e.target.value } : c,
                        ),
                      )
                    }
                    className="min-w-0 flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
                  >
                    <option value="">Select published workout plan...</option>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.mode})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={comp.durationMinutes}
                    onChange={(e) =>
                      setComponents((prev) =>
                        prev.map((c, i) =>
                          i === idx ? { ...c, durationMinutes: Number(e.target.value) } : c,
                        ),
                      )
                    }
                    className="w-20 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5"
                  />
                  {components.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => removeComponent(idx)}
                      className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>

            {/* Member Assignment Checkboxes */}
            <div className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
              <p className="font-bold">Assign Members ({selectedMemberIds.length} selected)</p>
              {members.length === 0 ? (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  No assigned members available. Assign members to a trainer first.
                </p>
              ) : (
                <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
                  {members.map((m) => {
                    const selected = selectedMemberIds.includes(m.memberId);
                    return (
                      <button
                        key={m.memberId}
                        type="button"
                        onClick={() => toggleMember(m.memberId)}
                        className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                          selected
                            ? 'bg-[var(--brand-primary)] text-black'
                            : 'border border-[var(--border-default)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {m.fullName} ({m.memberCode})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 font-extrabold text-black disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Workout Schedule'}
            </button>
          </form>
        </SurfaceCard>
      ) : null}

      {/* Calendar Results */}
      <SurfaceCard
        title={
          view === 'day'
            ? `Day View · ${anchorDate}`
            : view === 'week'
              ? 'Week View (Mon–Sun)'
              : 'Month View'
        }
        subtitle={`${calendar?.items.length ?? 0} scheduled workout(s)`}
      >
        {loading ? (
          <p className="text-xs text-[var(--text-secondary)]">Loading schedule...</p>
        ) : !calendar || calendar.items.length === 0 ? (
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-6 text-center text-xs text-[var(--text-secondary)]">
            <CalendarDays className="mx-auto mb-2 h-6 w-6 text-[var(--brand-primary)]" />
            No workouts scheduled for this {view}.
          </div>
        ) : (
          <div className="space-y-3">
            {view === 'month' ? (
              <div className="flex flex-wrap gap-2 pb-2">
                {Object.entries(calendar.countsByDate).map(([date, count]) => (
                  <button
                    key={date}
                    type="button"
                    onClick={() => {
                      setAnchorDate(date);
                      setView('day');
                    }}
                    className="rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/10 px-3 py-1.5 text-xs font-bold text-[var(--brand-primary)]"
                  >
                    {date}: {count}
                  </button>
                ))}
              </div>
            ) : null}

            {calendar.items.map((item) => (
              <div
                key={item.id}
                className="space-y-2 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-4 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-[var(--brand-primary)]">
                        {item.scheduledDate} · {item.startTime}
                      </span>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold">
                        {item.scheduleType === 'COMBINATION' ? (
                          <span className="inline-flex items-center gap-1">
                            <Layers className="h-3 w-3" />
                            COMBO
                          </span>
                        ) : (
                          'SINGLE'
                        )}
                      </span>
                      <span className="rounded-full bg-[var(--brand-primary)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--brand-primary)]">
                        {item.mode}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          item.status === 'CANCELLED'
                            ? 'bg-rose-500/20 text-rose-300'
                            : item.status === 'COMPLETED'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-extrabold">{item.title}</p>
                    <p className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                      <Clock className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                      {item.durationMinutes} min · Trainer: {item.trainerName} · Members:{' '}
                      {item.members.length}
                    </p>
                  </div>

                  {canManage && item.status === 'SCHEDULED' ? (
                    <button
                      type="button"
                      onClick={() => setCancelTarget(item)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-bold text-rose-300"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {item.components.map((c) => (
                    <span
                      key={c.id}
                      className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold"
                    >
                      #{c.ordering} {c.planName} ({c.durationMinutes}m)
                    </span>
                  ))}
                </div>

                {item.cancellationReason ? (
                  <p className="text-[11px] text-rose-300">
                    Cancelled reason: {item.cancellationReason}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>

      {/* Cancel Confirmation Dialog */}
      {cancelTarget ? (
        <div
          role="dialog"
          aria-label="Cancel workout schedule"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <form
            onSubmit={(e) => void handleConfirmCancel(e)}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-rose-500/50 bg-[var(--bg-surface)] p-5 text-xs"
          >
            <h3 className="text-sm font-extrabold text-rose-300">
              Cancel &ldquo;{cancelTarget.title}&rdquo;?
            </h3>
            <textarea
              required
              minLength={2}
              rows={3}
              placeholder="Enter cancellation reason (recorded in audit history)"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCancelTarget(null);
                  setCancelReason('');
                }}
                className="rounded-xl border border-[var(--border-default)] px-3 py-2 font-bold"
              >
                Keep
              </button>
              <button
                type="submit"
                className="rounded-xl bg-rose-500 px-3 py-2 font-extrabold text-white"
              >
                Confirm Cancel
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
