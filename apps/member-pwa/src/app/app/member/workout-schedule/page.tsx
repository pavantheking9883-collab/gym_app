'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { WorkoutSchedulePlannerWorkspace } from '../../../../components/WorkoutSchedulePlannerWorkspace';

export default function MemberWorkoutSchedulePage() {
  return (
    <AppShell workspace="member" title="My Workout Schedule">
      <WorkoutSchedulePlannerWorkspace roleScope="member" />
    </AppShell>
  );
}
