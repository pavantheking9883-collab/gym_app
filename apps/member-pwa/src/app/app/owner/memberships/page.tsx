'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { AdminMembershipsWorkspace } from '../../../../components/AdminMembershipsWorkspace';

export default function OwnerMembershipsPage() {
  return (
    <AppShell workspace="owner" title="Memberships">
      <AdminMembershipsWorkspace />
    </AppShell>
  );
}
