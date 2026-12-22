'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Flame, PlayCircle, Trophy } from 'lucide-react';

type MuscleGroup = 'Chest' | 'Back' | 'Legs' | 'Shoulders' | 'Arms' | 'Core';

interface ExerciseItem {
  id: string;
  name: string;
  sets: string;
  reps: string;
  cue: string;
}

const MUSCLE_WORKOUTS: Record<MuscleGroup, ExerciseItem[]> = {
  Chest: [
    { id: 'c1', name: 'Flat Barbell Bench Press', sets: '4', reps: '8–10', cue: 'Retract shoulder blades, control the lowering.' },
    { id: 'c2', name: 'Incline Dumbbell Press', sets: '3', reps: '10–12', cue: '30° bench angle for upper chest focus.' },
    { id: 'c3', name: 'Cable Chest Fly', sets: '3', reps: '12–15', cue: 'Squeeze hard at peak contraction.' },
    { id: 'c4', name: 'Push-Ups (Burnout)', sets: '3', reps: '15–20', cue: 'Full range of motion, core tight.' },
    { id: 'c5', name: 'Tricep Rope Pushdown', sets: '3', reps: '12–15', cue: 'Keep elbows pinned beside torso.' },
  ],
  Back: [
    { id: 'b1', name: 'Pull-Ups / Lat Pulldown', sets: '4', reps: '8–12', cue: 'Pull elbows down toward hips.' },
    { id: 'b2', name: 'Barbell Bent-Over Row', sets: '4', reps: '8–10', cue: 'Neutral spine, squeeze mid-back.' },
    { id: 'b3', name: 'Seated Cable Row', sets: '3', reps: '10–12', cue: 'Pause 1 second at chest.' },
    { id: 'b4', name: 'Face Pulls', sets: '3', reps: '15', cue: 'Great for posture & rear delts.' },
  ],
  Legs: [
    { id: 'l1', name: 'Barbell Back Squat', sets: '4', reps: '8–10', cue: 'Brace core, hit parallel safely.' },
    { id: 'l2', name: 'Romanian Deadlift', sets: '3', reps: '10–12', cue: 'Hinge hips back, feel hamstring stretch.' },
    { id: 'l3', name: 'Leg Press', sets: '3', reps: '12', cue: 'Do not lock out knees at top.' },
    { id: 'l4', name: 'Standing Calf Raises', sets: '4', reps: '15–20', cue: 'Pause at top & full stretch at bottom.' },
  ],
  Shoulders: [
    { id: 's1', name: 'Overhead Dumbbell Press', sets: '4', reps: '8–10', cue: 'Press straight up, avoid arching back.' },
    { id: 's2', name: 'Lateral Raises', sets: '4', reps: '12–15', cue: 'Lead with elbows, light controlled weight.' },
    { id: 's3', name: 'Rear Delt Fly', sets: '3', reps: '15', cue: 'Slow tempo, feel upper back.' },
  ],
  Arms: [
    { id: 'a1', name: 'EZ-Bar Bicep Curl', sets: '4', reps: '10–12', cue: 'Zero swinging, strict elbows.' },
    { id: 'a2', name: 'Hammer Curls', sets: '3', reps: '12', cue: 'Target brachialis & forearms.' },
    { id: 'a3', name: 'Overhead Tricep Extension', sets: '3', reps: '12', cue: 'Full stretch behind head.' },
  ],
  Core: [
    { id: 'cr1', name: 'Hanging Leg Raises', sets: '3', reps: '12–15', cue: 'Curl pelvis up, no momentum.' },
    { id: 'cr2', name: 'Cable Woodchoppers', sets: '3', reps: '12 each', cue: 'Tight obliques, controlled twist.' },
    { id: 'cr3', name: 'Plank Hold', sets: '3', reps: '60 sec', cue: 'Glutes squeezed, straight line.' },
  ],
};

const GROUPS: MuscleGroup[] = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'];

export function MemberWorkoutViewV2() {
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroup>('Chest');
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [streak, setStreak] = useState(5);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('tfci_workout_checks') ?? '{}') as Record<
        string,
        boolean
      >;
      setChecks(saved);
      const savedStreak = Number(localStorage.getItem('tfci_workout_streak') ?? '5');
      if (savedStreak > 0) setStreak(savedStreak);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const exercises = MUSCLE_WORKOUTS[selectedMuscle];
  const doneCount = exercises.filter((e) => checks[e.id]).length;
  const pct = Math.round((doneCount / exercises.length) * 100);
  const completedAll = doneCount === exercises.length;

  function toggleExercise(id: string) {
    const next = { ...checks, [id]: !checks[id] };
    setChecks(next);
    const allDoneNow = exercises.every((e) => next[e.id]);
    const nextStreak = allDoneNow && !completedAll ? streak + 1 : streak;
    setStreak(nextStreak);
    try {
      localStorage.setItem('tfci_workout_checks', JSON.stringify(next));
      localStorage.setItem('tfci_workout_streak', String(nextStreak));
    } catch {
      // Ignore storage errors
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      {/* Header Stats + Fire Streak */}
      <div className="flex items-center justify-between rounded-2xl border border-[var(--brand-primary)]/40 bg-[var(--bg-surface)] p-4">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--brand-primary)]">
            Today&apos;s Completion
          </p>
          <p className="text-xl font-extrabold">
            {doneCount}/{exercises.length} Done ({pct}%)
          </p>
        </div>
        <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2">
          <Flame className="h-5 w-5 text-amber-400" />
          <span className="text-sm font-extrabold text-amber-300">{streak} Day</span>
        </div>
      </div>

      {/* Muscle Selector */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {GROUPS.map((group) => (
          <button
            key={group}
            type="button"
            onClick={() => setSelectedMuscle(group)}
            className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
              selectedMuscle === group
                ? 'bg-[var(--brand-primary)] text-black'
                : 'border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            {group}
          </button>
        ))}
      </div>

      {/* 9:16 Vertical Training Video Slot (Ready for Real 9:16 .mp4 Upload!) */}
      <div className="mx-auto w-full max-w-[260px] overflow-hidden rounded-3xl border border-[var(--brand-primary)]/35 bg-black">
        <div className="relative flex aspect-[9/16] flex-col items-center justify-center bg-gradient-to-b from-neutral-900 via-black to-neutral-950 p-5 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--brand-primary)]/20 text-[var(--brand-primary)]">
            <PlayCircle className="h-9 w-9" />
          </span>
          <p className="mt-3 text-sm font-extrabold text-white">
            {selectedMuscle} Training Video
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">
            9:16 vertical demo slot — Coach Shahir video will play here.
          </p>
        </div>
      </div>

      {/* Completion Banner */}
      {completedAll ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-3 text-xs font-bold text-emerald-300">
          <Trophy className="h-4 w-4 shrink-0" />
          <span>{selectedMuscle} workout completed! Streak 🔥 {streak} days!</span>
        </div>
      ) : null}

      {/* Sets × Reps Checklist */}
      <div className="space-y-2.5">
        {exercises.map((ex) => {
          const checked = Boolean(checks[ex.id]);
          return (
            <label
              key={ex.id}
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
                checked
                  ? 'border-emerald-500/45 bg-emerald-500/10'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)]'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleExercise(ex.id)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-[#facc15]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-xs font-extrabold ${checked ? 'line-through opacity-75' : ''}`}>
                    {ex.name}
                  </p>
                  {checked ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : null}
                </div>
                <p className="mt-0.5 font-mono text-[11px] font-bold text-[var(--brand-primary)]">
                  {ex.sets} Sets × {ex.reps} Reps
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{ex.cue}</p>
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
}
