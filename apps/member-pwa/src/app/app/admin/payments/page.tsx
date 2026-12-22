'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { AdminPaymentsWorkspace } from '../../../../components/AdminPaymentsWorkspace';

export default function AdminPaymentsPage() {
  return (
    <AppShell workspace="admin" title="Payment Verification">
      <AdminPaymentsWorkspace />
    </AppShell>
  );
}
