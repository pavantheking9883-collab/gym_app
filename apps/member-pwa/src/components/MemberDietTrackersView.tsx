'use client';

import React, { useEffect, useState } from 'react';
import {
  Activity,
  Clock,
  Droplets,
  Dumbbell,
  Footprints,
  Minus,
  Plus,
  Utensils,
} from 'lucide-react';
import { SurfaceCard } from '@gym/ui';

const DIET_PLAN = [
  { id: 'd1', time: '07:00 AM', meal: 'Warm Water + 6 Soaked Almonds', qty: '1 glass + 6 nuts', macros: '90 kcal' },
  { id: 'd2', time: '08:30 AM', meal: '4 Eggs / 100g Paneer + Oats + Banana', qty: '1 bowl', macros: '480 kcal · 32g P' },
  { id: 'd3', time: '01:00 PM', meal: 'Steamed Rice / 2 Chapati + Chicken / Dal + Curd', qty: 'Full plate', macros: '620 kcal · 40g P' },
  { id: 'd4', time: '04:30 PM', meal: 'Roasted Chana / Apple + Black Coffee', qty: '1 handful', macros: '180 kcal · 10g P' },
  { id: 'd5', time: '08:00 PM', meal: 'Grilled Chicken / Paneer + Millets + Broccoli', qty: '1 bowl', macros: '510 kcal · 42g P' },
];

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

  function toggleMeal(id: string) {
    const next = { ...mealChecks, [id]: !mealChecks[id] };
    setMealChecks(next);
    try {
      localStorage.setItem('tfci_diet_checks', JSON.stringify(next));
    } catch {
      // Ignore
    }
  }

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

  const mealsDone = DIET_PLAN.filter((d) => mealChecks[d.id]).length;

  return (
    <div className="mx-auto max-w-md space-y-5">
      {/* Timed Daily Diet Plan */}
      <SurfaceCard title="Daily Diet Plan" subtitle="Sample body-type plan · With exact meal times">
        <div className="space-y-2.5">
          {DIET_PLAN.map((item) => {
            const checked = Boolean(mealChecks[item.id]);
            return (
              <label
                key={item.id}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                  checked
                    ? 'border-emerald-500/45 bg-emerald-500/10'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface-elevated)]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleMeal(item.id)}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#facc15]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 rounded bg-[var(--brand-primary)]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--brand-primary)]">
                      <Clock className="h-3 w-3" />
                      {item.time}
                    </span>
                    <span className="text-[10px] font-bold text-neutral-300">{item.macros}</span>
                  </div>
                  <p className={`mt-1 text-xs font-extrabold ${checked ? 'line-through opacity-75' : ''}`}>
                    {item.meal}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">Quantity: {item.qty}</p>
                </div>
              </label>
            );
          })}
        </div>
      </SurfaceCard>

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
