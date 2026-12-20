'use client';

import React from 'react';
import { getDictionary } from '@gym/localization';
import { AppShell } from '../../../../components/AppShell';
import { useAuthSession } from '../../../../components/AuthSessionProvider';
import { MemberTrackersView } from '../../../../components/MemberTrackersView';
import { getMemberCopy } from '../../../../data/member-preview-data';

export default function MemberTrackersPage() {
  const { locale } = useAuthSession();
  const t = getDictionary(locale);
  const copy = getMemberCopy(locale);

  return (
    <AppShell workspace="member" title={t.memberNav.trackers}>
      <MemberTrackersView copy={copy} />
    </AppShell>
  );
}
