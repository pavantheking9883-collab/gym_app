'use client';

import React from 'react';
import { getDictionary } from '@gym/localization';
import { SurfaceCard } from '@gym/ui';
import { AppShell } from '../../../components/AppShell';
import { useAuthSession } from '../../../components/AuthSessionProvider';
import { AdminMembersWorkspace } from '../../../components/workspaces/AdminMembersWorkspace';

export default function StaffWorkspacePage() {
  const { session, apiBaseUrl, locale } = useAuthSession();
  const t = getDictionary(locale).unifiedPwa;

  return (
    <AppShell workspace="staff" title={t.navDashboard}>
      <div className="space-y-4">
        <div id="members">
          <AdminMembersWorkspace
            locale={locale}
            accessToken={session.accessToken}
            permissions={session.permissions}
            apiBaseUrl={apiBaseUrl}
          />
        </div>

        <SurfaceCard title={t.navDashboard} subtitle={t.navAttendance}>
          <p className="text-xs text-[var(--text-secondary)]">
            Authorized front-desk member support active. Financial, owner-only, and exercise
            authoring controls are excluded for STAFF accounts.
          </p>
        </SurfaceCard>
      </div>
    </AppShell>
  );
}
