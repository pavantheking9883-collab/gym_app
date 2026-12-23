'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { WorkoutPlanBuilderWorkspace } from '../../../../components/WorkoutPlanBuilderWorkspace';

export default function TrainerWorkoutPlansPage() {
  return (
    <AppShell workspace="trainer" title="Workout Plans">
      <WorkoutPlanBuilderWorkspace />
    </AppShell>
  );
}
