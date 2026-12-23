'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { WorkoutSchedulePlannerWorkspace } from '../../../../components/WorkoutSchedulePlannerWorkspace';

export default function AdminWorkoutSchedulePage() {
  return (
    <AppShell workspace="admin" title="Workout Schedule">
      <WorkoutSchedulePlannerWorkspace roleScope="admin" />
    </AppShell>
  );
}
