'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { MemberProfileHubView } from '../../../../components/MemberProfileHubView';

export default function MemberProfilePage() {
  return (
    <AppShell workspace="member" title="Profile">
      <MemberProfileHubView />
    </AppShell>
  );
}
