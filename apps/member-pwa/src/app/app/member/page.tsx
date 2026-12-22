'use client';

import React from 'react';
import { AppShell } from '../../../components/AppShell';
import { MemberHeroHomeView } from '../../../components/MemberHeroHomeView';

export default function MemberHomePage() {
  return (
    <AppShell workspace="member" title="TFC I GYM">
      <MemberHeroHomeView />
    </AppShell>
  );
}
