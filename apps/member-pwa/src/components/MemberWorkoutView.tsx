'use client';

import React, { useState } from 'react';
import {
  ExerciseListCard,
  MobileBottomSheet,
  PortraitExerciseVideoPlayer,
  WorkoutProgramCard,
} from '@gym/ui';
import {
  EXERCISE_LIBRARY,
  type ExerciseLibraryItem,
  type MemberCopy,
} from '../data/member-preview-data';

export function MemberWorkoutView({ copy }: { copy: MemberCopy }) {
  const [mode, setMode] = useState<'STRENGTH' | 'RECOVERY'>('STRENGTH');
  const [completedIds, setCompletedIds] = useState<Set<string>>(() => new Set());
  const [selectedExercise, setSelectedExercise] = useState<ExerciseLibraryItem | null>(null);

  const filteredExercises = EXERCISE_LIBRARY.filter((ex) => ex.mode === mode);
  const completedCount = filteredExercises.filter((ex) => completedIds.has(ex.id)).length;
  const completionPct =
    filteredExercises.length > 0 ? (completedCount / filteredExercises.length) * 100 : 0;

  function toggleComplete(id: string) {
    setCompletedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-4">
      {/* Strictly Two Modes: Strength Mode & Recovery Mode */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5">
        <button
          type="button"
          onClick={() => setMode('STRENGTH')}
          className={`min-h-[44px] rounded-xl text-xs font-bold transition ${
            mode === 'STRENGTH'
              ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          {copy.strengthMode}
        </button>
        <button
          type="button"
          onClick={() => setMode('RECOVERY')}
          className={`min-h-[44px] rounded-xl text-xs font-bold transition ${
            mode === 'RECOVERY'
              ? 'bg-[var(--status-success)] text-[#0b0d12]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          {copy.recoveryMode}
        </button>
      </div>

      {/* Program Card */}
      <div className="space-y-2.5">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">{copy.programsTitle}</h2>
        <WorkoutProgramCard
          title={
            mode === 'STRENGTH'
              ? 'Hypertrophy & Compound Strength'
              : 'Active Mobility & Spine Recovery'
          }
          modeLabel={mode}
          modeTone={mode === 'STRENGTH' ? 'strength' : 'recovery'}
          meta={`${completedCount} / ${filteredExercises.length} exercises completed`}
          progressPercent={completionPct}
          ctaLabel={filteredExercises[0] ? 'Watch First' : 'Open'}
          onSelect={() => {
            if (filteredExercises[0]) setSelectedExercise(filteredExercises[0]);
          }}
        />
      </div>

      {/* Exercise Library */}
      <div className="space-y-2.5">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          {copy.exerciseLibraryTitle}
        </h2>
        <div className="space-y-2.5">
          {filteredExercises.map((ex) => (
            <ExerciseListCard
              key={ex.id}
              name={ex.name}
              targetMuscle={ex.targetMuscle}
              difficulty={ex.difficulty}
              prescription={`${ex.sets} sets × ${ex.reps} · ${ex.restSeconds}s rest`}
              completed={completedIds.has(ex.id)}
              onOpenVideo={() => setSelectedExercise(ex)}
              onToggleComplete={() => toggleComplete(ex.id)}
            />
          ))}
        </div>
      </div>

      {/* Portrait 9:16 Exercise Video Experience Bottom Sheet */}
      <MobileBottomSheet
        open={selectedExercise !== null}
        title={selectedExercise?.name ?? ''}
        onClose={() => setSelectedExercise(null)}
      >
        {selectedExercise && (
          <PortraitExerciseVideoPlayer
            exercise={selectedExercise}
            labels={{
              sets: 'Sets',
              reps: 'Reps',
              rest: 'Rest',
              startRest: 'Start Rest Timer',
              resetRest: 'Reset',
              instructions: 'Instructions',
              posture: 'Posture Cue',
              mistakes: 'Common Mistakes',
              safety: 'Safety Notes',
              noAsset:
                'Trainer demonstration video will appear here once uploaded by your coach (no external video URLs).',
              resume: 'Resume',
            }}
          />
        )}
      </MobileBottomSheet>
    </div>
  );
}
