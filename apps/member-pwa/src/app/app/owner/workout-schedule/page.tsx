'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { WorkoutSchedulePlannerWorkspace } from '../../../../components/WorkoutSchedulePlannerWorkspace';

export default function OwnerWorkoutSchedulePage() {
  return (
    <AppShell workspace="owner" title="Workout Schedule">
      <WorkoutSchedulePlannerWorkspace roleScope="owner" />
    </AppShell>
  );
}
