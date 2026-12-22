'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { MemberWorkoutViewV2 } from '../../../../components/MemberWorkoutViewV2';

export default function MemberWorkoutPage() {
  return (
    <AppShell workspace="member" title="Workout">
      <MemberWorkoutViewV2 />
    </AppShell>
  );
}
