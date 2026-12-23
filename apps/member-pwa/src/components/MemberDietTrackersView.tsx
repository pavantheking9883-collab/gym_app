'use client';

import React, { useEffect, useState } from 'react';
import {
  Activity,
  Droplets,
  Dumbbell,
  Footprints,
  Minus,
  Plus,
  Utensils,
} from 'lucide-react';
import { SurfaceCard } from '@gym/ui';
import { DailyRemindersCard } from './DailyRemindersCard';
import { EditableDietPlanCard } from './EditableDietPlanCard';

const MUSCLE_MASS_HISTORY = [
  { label: 'Week 1', kg: 31.2 },
  { label: 'Week 4', kg: 32.0 },
  { label: 'Week 8', kg: 32.9 },
  { label: 'Now', kg: 33.8 },
];

export function MemberDietTrackersView() {
  const [mealChecks, setMealChecks] = useState<Record<string, boolean>>({});
  const [water, setWater] = useState(6);
  const [steps, setSteps] = useState(6500);
  const [workoutDone, setWorkoutDone] = useState(0);

  useEffect(() => {
    try {
      setMealChecks(
        JSON.parse(localStorage.getItem('tfci_diet_checks') ?? '{}') as Record<string, boolean>,
      );
      const w = Number(localStorage.getItem('tfci_water_glasses') ?? '6');
      if (!Number.isNaN(w)) setWater(w);
      const s = Number(localStorage.getItem('tfci_steps_count') ?? '6500');
      if (!Number.isNaN(s)) setSteps(s);
      const wc = JSON.parse(localStorage.getItem('tfci_workout_checks') ?? '{}') as Record<
        string,
        boolean
      >;
      setWorkoutDone(Object.values(wc).filter(Boolean).length);
    } catch {
      // Ignore storage errors
    }
  }, []);

  function updateWater(delta: number) {
    const next = Math.max(0, Math.min(12, water + delta));
    setWater(next);
    try {
      localStorage.setItem('tfci_water_glasses', String(next));
    } catch {
      // Ignore
    }
  }

  function updateSteps(delta: number) {
    const next = Math.max(0, steps + delta);
    setSteps(next);
    try {
      localStorage.setItem('tfci_steps_count', String(next));
    } catch {
      // Ignore
    }
  }

  const mealsDone = Object.values(mealChecks).filter(Boolean).length;

  return (
    <div className="mx-auto max-w-md space-y-5">
      {/* Editable Timed Daily Diet Plan */}
      <EditableDietPlanCard editorRole="MEMBER" showCheckboxes />

      {/* Daily Alarms, Timed "Hey Hero" Reminders & Every 2-Hour Water Alert */}
      <DailyRemindersCard allowAdminEdit={false} />

      {/* TRACKERS SECTION */}
      <div id="trackers" className="space-y-3">
        <h2 className="px-1 text-xs font-extrabold uppercase tracking-widest text-[var(--brand-primary)]">
          Trackers
        </h2>

        {/* Muscle Mass Growth (Past → Present) */}
        <SurfaceCard title="Muscle Mass (Past → Present)" subtitle="+2.6 kg gained (sample trend)">
          <div className="grid grid-cols-4 items-end gap-2 pt-2">
            {MUSCLE_MASS_HISTORY.map((pt) => {
              const heightPct = Math.round(((pt.kg - 29) / 6) * 100);
              return (
                <div key={pt.label} className="flex flex-col items-center gap-1">
                  <span className="text-[10px] font-bold text-[var(--brand-primary)]">
                    {pt.kg} kg
                  </span>
                  <div className="flex h-20 w-full items-end rounded-lg bg-white/5 p-1">
                    <div
                      className="w-full rounded bg-[var(--brand-primary)]"
                      style={{ height: `${Math.max(20, Math.min(100, heightPct))}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-[var(--text-secondary)]">{pt.label}</span>
                </div>
              );
            })}
          </div>
        </SurfaceCard>

        {/* Water Tracker */}
        <div className="flex items-center justify-between rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center gap-2.5">
            <Droplets className="h-5 w-5 text-sky-400" />
            <div>
              <p className="text-xs font-extrabold">Water Tracker</p>
              <p className="text-[11px] text-[var(--text-secondary)]">{water} / 10 glasses</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updateWater(-1)}
              className="rounded-lg border border-[var(--border-default)] p-1.5"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updateWater(1)}
              className="rounded-lg bg-sky-500/20 p-1.5 text-sky-300"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Steps Tracker */}
        <div className="flex items-center justify-between rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center gap-2.5">
            <Footprints className="h-5 w-5 text-emerald-400" />
            <div>
              <p className="text-xs font-extrabold">Steps Tracker</p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {steps.toLocaleString('en-IN')} / 10,000 steps
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updateSteps(-500)}
              className="rounded-lg border border-[var(--border-default)] px-2 py-1 text-xs font-bold"
            >
              −500
            </button>
            <button
              type="button"
              onClick={() => updateSteps(500)}
              className="rounded-lg bg-emerald-500/20 px-2 py-1 text-xs font-bold text-emerald-300"
            >
              +500
            </button>
          </div>
        </div>

        {/* Food & Workout Tracker Summary */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5">
            <Utensils className="h-4 w-4 text-[var(--brand-primary)]" />
            <p className="mt-1.5 text-base font-extrabold">{mealsDone}/5</p>
            <p className="text-[11px] text-[var(--text-secondary)]">Food Tracker</p>
          </div>
          <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5">
            <Dumbbell className="h-4 w-4 text-[var(--brand-primary)]" />
            <p className="mt-1.5 text-base font-extrabold">{workoutDone} Sets</p>
            <p className="text-[11px] text-[var(--text-secondary)]">Workout Tracker</p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-[10px] text-[var(--text-secondary)]">
          <Activity className="h-3.5 w-3.5 shrink-0 text-[var(--brand-primary)]" />
          <span>Trackers show sample preview data saved on this device until live sync is enabled.</span>
        </div>
      </div>
    </div>
  );
}
