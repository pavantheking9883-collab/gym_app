'use client';

import React from 'react';
import { AdminOwnerDashboardHub } from '../../../components/AdminOwnerDashboardHub';
import { AppShell } from '../../../components/AppShell';

export default function AdminWorkspacePage() {
  return (
    <AppShell workspace="admin" title="Admin Control Center">
      <AdminOwnerDashboardHub workspace="admin" />
    </AppShell>
  );
}
