'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { GymApiClient } from '@gym/api-client';
import type {
  ExerciseSummaryDto,
  WorkoutMode,
  WorkoutPlanSummaryDto,
} from '@gym/types';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from './AuthSessionProvider';

export function WorkoutPlanBuilderWorkspace() {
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

  const [plans, setPlans] = useState<WorkoutPlanSummaryDto[]>([]);
  const [exercises, setExercises] = useState<ExerciseSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Builder form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<WorkoutMode>('STRENGTH');
  const [difficulty, setDifficulty] = useState<'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'>(
    'BEGINNER',
  );
  const [dayTitle, setDayTitle] = useState('Day 1');
  const [rows, setRows] = useState<
    Array<{ exerciseId: string; sets: number; targetReps: string; restSeconds: number }>
  >([{ exerciseId: '', sets: 3, targetReps: '10-12', restSeconds: 60 }]);
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    if (!session.accessToken) return;
    setLoading(true);
    try {
      const [planRes, exRes] = await Promise.all([
        api.listWorkoutPlans({ pageSize: 50 }),
        api.listExercises({ status: 'PUBLISHED', pageSize: 50 }),
      ]);
      setPlans(planRes.items);
      setExercises(exRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workout plans.');
    } finally {
      setLoading(false);
    }
  }, [api, session.accessToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const cleaned = rows.filter((r) => r.exerciseId);
    if (cleaned.length === 0) {
      setError('Add at least one published exercise from the WE-1 Exercise Library.');
      return;
    }
    setSaving(true);
    try {
      await api.createWorkoutPlan({
        name: name.trim(),
        description: description.trim() || null,
        mode,
        difficulty,
        duration: 4,
        days: [
          {
            dayNumber: 1,
            title: dayTitle.trim() || 'Day 1',
            ordering: 1,
            exercises: cleaned.map((r, idx) => ({
              exerciseId: r.exerciseId,
              ordering: idx + 1,
              sets: Number(r.sets),
              targetReps: r.targetReps.trim(),
              restSeconds: Number(r.restSeconds),
            })),
          },
        ],
      });
      setName('');
      setDescription('');
      setRows([{ exerciseId: '', sets: 3, targetReps: '10-12', restSeconds: 60 }]);
      setFeedback('Draft workout plan created.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workout plan.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish(planId: string) {
    setError(null);
    try {
      await api.publishWorkoutPlan(planId);
      setFeedback('Workout plan published and ready for scheduling.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish workout plan.');
    }
  }

  async function handleArchive(planId: string) {
    setError(null);
    try {
      await api.archiveWorkoutPlan(planId);
      setFeedback('Workout plan archived.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to archive workout plan.');
    }
  }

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

      <SurfaceCard
        title="Workout Plan Builder"
        subtitle="Create DRAFT plans using PUBLISHED exercises from WE-1 Exercise Library"
      >
        <form onSubmit={(e) => void handleCreatePlan(e)} className="space-y-3 text-xs">
          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              required
              minLength={2}
              placeholder="Plan Name (e.g. Chest Hypertrophy)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 sm:col-span-2"
            />
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as WorkoutMode)}
              className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2"
            >
              <option value="STRENGTH">STRENGTH</option>
              <option value="RECOVERY">RECOVERY</option>
            </select>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Day Title (e.g. Push Day)"
              value={dayTitle}
              onChange={(e) => setDayTitle(e.target.value)}
              className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 sm:col-span-2"
            />
            <select
              value={difficulty}
              onChange={(e) =>
                setDifficulty(e.target.value as 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED')
              }
              className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2"
            >
              <option value="BEGINNER">BEGINNER</option>
              <option value="INTERMEDIATE">INTERMEDIATE</option>
              <option value="ADVANCED">ADVANCED</option>
            </select>
          </div>

          <div className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
            <div className="flex items-center justify-between">
              <p className="font-bold text-[var(--brand-primary)]">Exercises ({rows.length})</p>
              <button
                type="button"
                onClick={() =>
                  setRows((prev) => [
                    ...prev,
                    { exerciseId: '', sets: 3, targetReps: '10-12', restSeconds: 60 },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--brand-primary)]/40 px-2.5 py-1 font-bold text-[var(--brand-primary)]"
              >
                <Plus className="h-3 w-3" />
                Add Exercise
              </button>
            </div>
            {rows.map((row, idx) => (
              <div key={idx} className="grid gap-2 sm:grid-cols-12">
                <select
                  required
                  value={row.exerciseId}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, exerciseId: e.target.value } : r)),
                    )
                  }
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 sm:col-span-5"
                >
                  <option value="">Select published exercise...</option>
                  {exercises.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} ({ex.primaryMuscleGroup})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={row.sets}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, sets: Number(e.target.value) } : r)),
                    )
                  }
                  placeholder="Sets"
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 sm:col-span-2"
                />
                <input
                  type="text"
                  required
                  value={row.targetReps}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, targetReps: e.target.value } : r)),
                    )
                  }
                  placeholder="Reps"
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 sm:col-span-2"
                />
                <input
                  type="number"
                  min={0}
                  max={900}
                  value={row.restSeconds}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((r, i) =>
                        i === idx ? { ...r, restSeconds: Number(e.target.value) } : r,
                      ),
                    )
                  }
                  placeholder="Rest (s)"
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 sm:col-span-2"
                />
                {rows.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300 sm:col-span-1"
                  >
                    <Trash2 className="mx-auto h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 font-extrabold text-black disabled:opacity-60"
          >
            {saving ? 'Saving Draft...' : 'Save Draft Plan'}
          </button>
        </form>
      </SurfaceCard>

      <SurfaceCard title="Workout Plans" subtitle={`${plans.length} plan(s) in this gym`}>
        {loading ? (
          <p className="text-xs text-[var(--text-secondary)]">Loading plans...</p>
        ) : plans.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No workout plans created yet.</p>
        ) : (
          <div className="space-y-2.5 text-xs">
            {plans.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3.5"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <p className="font-extrabold">{p.name}</p>
                    <span className="rounded-full bg-[var(--brand-primary)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--brand-primary)]">
                      {p.mode}
                    </span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold">
                      {p.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    v{p.version} · {p.dayCount} day(s) · {p.exerciseCount} exercise(s) ·{' '}
                    {p.difficulty}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {p.status === 'DRAFT' ? (
                    <button
                      type="button"
                      onClick={() => void handlePublish(p.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 font-extrabold text-black"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Publish
                    </button>
                  ) : p.status === 'PUBLISHED' ? (
                    <button
                      type="button"
                      onClick={() => void handleArchive(p.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 px-3 py-1.5 font-bold text-amber-300"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archive
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
