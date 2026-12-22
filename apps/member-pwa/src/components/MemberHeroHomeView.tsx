'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Utensils,
} from 'lucide-react';
import { SurfaceCard } from '@gym/ui';

function getHeroGreeting(): string {
  const istHour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      hour12: false,
    }).format(new Date()),
  );
  if (istHour >= 5 && istHour < 12) return 'Good Morning, HERO!';
  if (istHour >= 12 && istHour < 17) return 'Good Afternoon, HERO!';
  if (istHour >= 17 && istHour < 21) return 'Good Evening, HERO!';
  return 'Good Night, HERO!';
}

const TODAY_SCHEDULE = [
  { time: '06:00 AM', title: 'Warm-up & Mobility', detail: 'Dynamic stretch · 10 mins' },
  { time: '06:15 AM', title: 'Chest & Triceps Strength', detail: 'Coach Shahir split · 5 exercises' },
  { time: '07:30 AM', title: 'High-Protein Breakfast', detail: 'Eggs / Paneer + Oats + Banana' },
  { time: '01:00 PM', title: 'Balanced Lunch', detail: 'Rice / Chapati + Chicken / Dal + Curd' },
  { time: '05:30 PM', title: 'Steps & Hydration Check', detail: 'Target: 10,000 steps · 10 glasses' },
  { time: '08:00 PM', title: 'Lean Recovery Dinner', detail: 'Grilled Chicken / Paneer + Broccoli' },
];

export function MemberHeroHomeView() {
  const [greeting, setGreeting] = useState('Welcome, HERO!');
  const [streak, setStreak] = useState(5);
  const [workoutDone, setWorkoutDone] = useState(0);
  const [workoutTotal, setWorkoutTotal] = useState(5);
  const [waterGlasses, setWaterGlasses] = useState(6);
  const [steps, setSteps] = useState(6500);
  const [mealsDone, setMealsDone] = useState(3);

  useEffect(() => {
    setGreeting(getHeroGreeting());
    try {
      const savedChecks = JSON.parse(localStorage.getItem('tfci_workout_checks') ?? '{}') as Record<
        string,
        boolean
      >;
      const checkedCount = Object.values(savedChecks).filter(Boolean).length;
      if (checkedCount > 0) setWorkoutDone(Math.min(checkedCount, 5));
      const savedStreak = Number(localStorage.getItem('tfci_workout_streak') ?? '5');
      if (savedStreak > 0) setStreak(savedStreak);
      const savedWater = Number(localStorage.getItem('tfci_water_glasses') ?? '6');
      if (!Number.isNaN(savedWater)) setWaterGlasses(savedWater);
      const savedSteps = Number(localStorage.getItem('tfci_steps_count') ?? '6500');
      if (!Number.isNaN(savedSteps)) setSteps(savedSteps);
      const savedMeals = JSON.parse(localStorage.getItem('tfci_diet_checks') ?? '{}') as Record<
        string,
        boolean
      >;
      const mealCount = Object.values(savedMeals).filter(Boolean).length;
      if (mealCount > 0) setMealsDone(mealCount);
    } catch {
      // Ignore storage errors
    }
    setWorkoutTotal(5);
  }, []);

  const workoutPct = Math.round((workoutDone / workoutTotal) * 100);

  return (
    <div className="mx-auto max-w-md space-y-4">
      {/* Dynamic Time-of-Day HERO Greeting + Fire Streak */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--brand-primary)]/40 bg-gradient-to-br from-[#1b1910] via-[#12141a] to-[#0b0d12] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--brand-primary)]">
              TFC I GYM · Daily Focus
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white">{greeting}</h1>
            <p className="mt-1 text-xs text-neutral-300">
              Stay consistent today. Every rep counts.
            </p>
          </div>
          <div className="flex flex-col items-center rounded-2xl border border-amber-500/40 bg-amber-500/15 px-3 py-2">
            <Flame className="h-5 w-5 text-amber-400" />
            <span className="text-sm font-extrabold text-amber-300">{streak}</span>
            <span className="text-[9px] font-bold uppercase text-amber-200">Streak</span>
          </div>
        </div>

        <div className="mt-4 space-y-1.5">
          <div className="flex justify-between text-[11px] font-bold">
            <span className="text-neutral-300">Today&apos;s Workout Progress</span>
            <span className="text-[var(--brand-primary)]">{workoutPct}%</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[var(--brand-primary)] transition-all"
              style={{ width: `${workoutPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Workout & Daily Trackers Strip */}
      <section className="grid grid-cols-2 gap-2.5">
        <Link
          href="/app/member/workout"
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 transition hover:border-[var(--brand-primary)]/50"
        >
          <Dumbbell className="h-4 w-4 text-[var(--brand-primary)]" />
          <p className="mt-2 text-lg font-extrabold">
            {workoutDone}/{workoutTotal}
          </p>
          <p className="text-[11px] text-[var(--text-secondary)]">Workout Sets</p>
        </Link>
        <Link
          href="/app/member/nutrition"
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 transition hover:border-[var(--brand-primary)]/50"
        >
          <Utensils className="h-4 w-4 text-[var(--brand-primary)]" />
          <p className="mt-2 text-lg font-extrabold">{mealsDone}/5</p>
          <p className="text-[11px] text-[var(--text-secondary)]">Diet Meals</p>
        </Link>
        <Link
          href="/app/member/nutrition#trackers"
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 transition hover:border-sky-400/50"
        >
          <Droplets className="h-4 w-4 text-sky-400" />
          <p className="mt-2 text-lg font-extrabold">{waterGlasses}/10</p>
          <p className="text-[11px] text-[var(--text-secondary)]">Water Glasses</p>
        </Link>
        <Link
          href="/app/member/nutrition#trackers"
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 transition hover:border-emerald-400/50"
        >
          <Footprints className="h-4 w-4 text-emerald-400" />
          <p className="mt-2 text-lg font-extrabold">{steps.toLocaleString('en-IN')}</p>
          <p className="text-[11px] text-[var(--text-secondary)]">Steps Today</p>
        </Link>
      </section>

      {/* Today's Schedule */}
      <SurfaceCard title="Today's Schedule" subtitle="Sample daily plan · Coach Shahir">
        <div className="space-y-2.5">
          {TODAY_SCHEDULE.map((item, idx) => (
            <div
              key={item.time}
              className="flex items-start gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3"
            >
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--brand-primary)]/15 px-2 py-1 font-mono text-[10px] font-bold text-[var(--brand-primary)]">
                <Clock className="h-3 w-3" />
                {item.time}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold">{item.title}</p>
                <p className="text-[11px] text-[var(--text-secondary)]">{item.detail}</p>
              </div>
              {idx < 2 ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : null}
            </div>
          ))}
        </div>
      </SurfaceCard>
    </div>
  );
}
