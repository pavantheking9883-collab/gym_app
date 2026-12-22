'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { AdminPaymentsWorkspace } from '../../../../components/AdminPaymentsWorkspace';

export default function OwnerPaymentsPage() {
  return (
    <AppShell workspace="owner" title="Payments & Revenue">
      <AdminPaymentsWorkspace />
    </AppShell>
  );
}
