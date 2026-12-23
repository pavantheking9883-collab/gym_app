'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { WorkoutSchedulePlannerWorkspace } from '../../../../components/WorkoutSchedulePlannerWorkspace';

export default function TrainerWorkoutSchedulePage() {
  return (
    <AppShell workspace="trainer" title="Workout Schedule">
      <WorkoutSchedulePlannerWorkspace roleScope="trainer" />
    </AppShell>
  );
}
