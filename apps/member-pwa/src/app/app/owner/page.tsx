'use client';

import React from 'react';
import { AdminOwnerDashboardHub } from '../../../components/AdminOwnerDashboardHub';
import { AppShell } from '../../../components/AppShell';

export default function OwnerWorkspacePage() {
  return (
    <AppShell workspace="owner" title="Owner Control Center">
      <AdminOwnerDashboardHub workspace="owner" />
    </AppShell>
  );
}
