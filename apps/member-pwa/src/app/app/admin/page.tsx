'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Dumbbell, UserCheck, Users } from 'lucide-react';
import { getDictionary } from '@gym/localization';
import { SurfaceCard } from '@gym/ui';
import { AppShell } from '../../../components/AppShell';
import { useAuthSession } from '../../../components/AuthSessionProvider';
import { AdminMembersWorkspace } from '../../../components/workspaces/AdminMembersWorkspace';
import { AdminRegistrationsWorkspace } from '../../../components/workspaces/AdminRegistrationsWorkspace';

export default function AdminWorkspacePage() {
  const { session, apiBaseUrl, locale } = useAuthSession();
  const dict = getDictionary(locale);
  const [tab, setTab] = useState<'members' | 'registrations'>('members');
  const canReadExercises = session.permissions.includes('workout:read');

  return (
    <AppShell workspace="admin" title={dict.adminNav.overview}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('members')}
            className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3.5 py-2 text-xs font-bold transition ${
              tab === 'members'
                ? 'bg-[var(--brand-primary)] text-black'
                : 'border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>{dict.adminNav.members}</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('registrations')}
            className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3.5 py-2 text-xs font-bold transition ${
              tab === 'registrations'
                ? 'bg-[var(--brand-primary)] text-black'
                : 'border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            <span>{dict.registrations.navTitle}</span>
          </button>

          {canReadExercises ? (
            <Link
              href="/app/trainer/exercises"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]"
            >
              <Dumbbell className="h-4 w-4 text-[var(--brand-primary)]" />
              <span>{dict.exerciseLibrary.title}</span>
            </Link>
          ) : null}
        </div>

        {tab === 'members' ? (
          <div id="members">
            <AdminMembersWorkspace
              locale={locale}
              accessToken={session.accessToken}
              permissions={session.permissions}
              apiBaseUrl={apiBaseUrl}
            />
          </div>
        ) : (
          <div id="registrations">
            <AdminRegistrationsWorkspace
              locale={locale}
              accessToken={session.accessToken}
              permissions={session.permissions}
              apiBaseUrl={apiBaseUrl}
            />
          </div>
        )}

        <SurfaceCard title={dict.adminNav.overview} subtitle={dict.shell.adminSubtitle}>
          <p className="text-xs text-[var(--text-secondary)]">{dict.shell.foundationNotice}</p>
        </SurfaceCard>
      </div>
    </AppShell>
  );
}
