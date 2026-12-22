'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { AdminMembershipsWorkspace } from '../../../../components/AdminMembershipsWorkspace';

export default function AdminMembershipsPage() {
  return (
    <AppShell workspace="admin" title="Memberships">
      <AdminMembershipsWorkspace />
    </AppShell>
  );
}
