'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { MemberMembershipView } from '../../../../components/MemberMembershipView';

export default function MemberMembershipPage() {
  return (
    <AppShell workspace="member" title="Membership">
      <MemberMembershipView />
    </AppShell>
  );
}
