'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { MemberDietTrackersView } from '../../../../components/MemberDietTrackersView';

export default function MemberNutritionPage() {
  return (
    <AppShell workspace="member" title="Diet & Trackers">
      <MemberDietTrackersView />
    </AppShell>
  );
}
