'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { MemberPaymentsView } from '../../../../components/MemberPaymentsView';

export default function MemberPaymentsPage() {
  return (
    <AppShell workspace="member" title="Payments & Receipts">
      <MemberPaymentsView />
    </AppShell>
  );
}
