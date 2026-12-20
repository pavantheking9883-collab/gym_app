'use client';

import React from 'react';
import { getDictionary } from '@gym/localization';
import { AppShell } from '../../../../components/AppShell';
import { useAuthSession } from '../../../../components/AuthSessionProvider';
import { MemberWorkoutView } from '../../../../components/MemberWorkoutView';
import { getMemberCopy } from '../../../../data/member-preview-data';

export default function MemberWorkoutPage() {
  const { locale } = useAuthSession();
  const t = getDictionary(locale);
  const copy = getMemberCopy(locale);

  return (
    <AppShell workspace="member" title={t.memberNav.workout}>
      <MemberWorkoutView copy={copy} />
    </AppShell>
  );
}
