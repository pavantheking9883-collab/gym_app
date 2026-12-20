'use client';

import React from 'react';
import { getDictionary } from '@gym/localization';
import { AppShell } from '../../../../components/AppShell';
import { useAuthSession } from '../../../../components/AuthSessionProvider';
import { MemberProfileView } from '../../../../components/MemberProfileView';
import { getMemberCopy } from '../../../../data/member-preview-data';

export default function MemberProfilePage() {
  const { locale, theme, toggleLocale, toggleTheme } = useAuthSession();
  const t = getDictionary(locale);
  const copy = getMemberCopy(locale);

  return (
    <AppShell workspace="member" title={t.memberNav.profile}>
      <MemberProfileView
        copy={copy}
        locale={locale}
        theme={theme}
        onToggleLocale={toggleLocale}
        onToggleTheme={toggleTheme}
      />
    </AppShell>
  );
}
