'use client';

import React from 'react';
import Link from 'next/link';
import { Dumbbell } from 'lucide-react';
import { getDictionary } from '@gym/localization';
import { SurfaceCard } from '@gym/ui';
import { AppShell } from '../../../components/AppShell';
import { useAuthSession } from '../../../components/AuthSessionProvider';
import { TrainerAssignedMembersWorkspace } from '../../../components/workspaces/TrainerAssignedMembersWorkspace';

export default function TrainerWorkspacePage() {
  const { session, apiBaseUrl, locale } = useAuthSession();
  const dict = getDictionary(locale);
  const canReadExercises = session.permissions.includes('workout:read');

  return (
    <AppShell workspace="trainer" title={dict.trainerNav.dashboard}>
      <div className="space-y-4">
        {canReadExercises ? (
          <SurfaceCard
            title={dict.exerciseLibrary.title}
            subtitle={dict.exerciseLibrary.trainerSubtitle}
          >
            <Link
              href="/app/trainer/exercises"
              className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 text-xs font-bold text-black"
            >
              <Dumbbell className="h-4 w-4" />
              <span>{dict.exerciseLibrary.title}</span>
            </Link>
          </SurfaceCard>
        ) : null}

        <div id="members">
          <TrainerAssignedMembersWorkspace
            locale={locale}
            accessToken={session.accessToken}
            permissions={session.permissions}
            apiBaseUrl={apiBaseUrl}
          />
        </div>
      </div>
    </AppShell>
  );
}
