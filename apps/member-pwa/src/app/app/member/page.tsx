'use client';

import React, { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { getDictionary } from '@gym/localization';
import { AppShell } from '../../../components/AppShell';
import { useAuthSession } from '../../../components/AuthSessionProvider';
import { MemberHomeView } from '../../../components/MemberHomeView';
import { getMemberCopy } from '../../../data/member-preview-data';
import { resolveLegacyMemberTabRedirect } from '../../../lib/unified-auth';

function MemberHomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale } = useAuthSession();

  const tabParam = searchParams.get('tab');
  const legacyRedirect = resolveLegacyMemberTabRedirect(tabParam, searchParams);

  useEffect(() => {
    if (legacyRedirect) {
      router.replace(legacyRedirect);
    }
  }, [legacyRedirect, router]);

  const t = getDictionary(locale);
  const copy = getMemberCopy(locale);

  if (legacyRedirect) {
    return null;
  }

  return (
    <AppShell workspace="member" title={t.memberNav.home}>
      <MemberHomeView locale={locale} copy={copy} />
    </AppShell>
  );
}

export default function MemberWorkspacePage() {
  return (
    <Suspense fallback={null}>
      <MemberHomeContent />
    </Suspense>
  );
}
