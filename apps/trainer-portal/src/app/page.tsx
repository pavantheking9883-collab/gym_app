'use client';

import React, { useEffect, useState } from 'react';
import { Calendar, Dumbbell, LayoutDashboard, MessageSquare, Users, Utensils } from 'lucide-react';
import { getDictionary } from '@gym/localization';
import type { Locale, PermissionKey, ThemeMode } from '@gym/types';
import { EmptyState, FoundationControls, RbacMfaPreviewPanel, SurfaceCard } from '@gym/ui';
import { TrainerAssignedMembersWorkspace } from '../components/TrainerAssignedMembersWorkspace';

export default function TrainerShellPage() {
  const [locale, setLocale] = useState<Locale>('en');
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [activeKey, setActiveKey] = useState('dashboard');
  const [liveAuth, setLiveAuth] = useState<{
    accessToken: string | null;
    permissions: PermissionKey[];
  }>({ accessToken: null, permissions: [] });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.classList.toggle('light', theme === 'light');
  }, [theme]);

  const t = getDictionary(locale);

  const navItems = [
    {
      key: 'dashboard',
      label: t.trainerNav.dashboard,
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    { key: 'members', label: t.trainerNav.members, icon: <Users className="h-4 w-4" /> },
    { key: 'workouts', label: t.trainerNav.workouts, icon: <Dumbbell className="h-4 w-4" /> },
    { key: 'nutrition', label: t.trainerNav.nutrition, icon: <Utensils className="h-4 w-4" /> },
    { key: 'schedule', label: t.trainerNav.schedule, icon: <Calendar className="h-4 w-4" /> },
    { key: 'messages', label: t.trainerNav.messages, icon: <MessageSquare className="h-4 w-4" /> },
  ];

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 border-r border-[var(--border-default)] bg-[var(--bg-surface)] md:flex md:flex-col">
        <div className="border-b border-[var(--border-default)] px-5 py-4">
          <h1 className="text-base font-bold">{t.common.appName}</h1>
          <p className="text-xs text-[var(--text-secondary)]">{t.shell.trainerSubtitle}</p>
        </div>
        <nav aria-label="Trainer sidebar" className="flex-1 space-y-1 p-3">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveKey(item.key)}
              className={`flex w-full items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition ${
                activeKey === item.key
                  ? 'bg-[var(--bg-surface-elevated)] text-[var(--brand-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-6">
          <span className="text-sm font-semibold">
            {navItems.find((n) => n.key === activeKey)?.label}
          </span>
          <FoundationControls
            locale={locale}
            theme={theme}
            onToggleLocale={() => setLocale((l) => (l === 'en' ? 'te' : 'en'))}
            onToggleTheme={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
          />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-6">
          <RbacMfaPreviewPanel
            surface="trainer"
            activeSection={activeKey}
            onSessionChange={(session) =>
              setLiveAuth({
                accessToken: session.accessToken,
                permissions: session.permissions,
              })
            }
          />
          {activeKey === 'members' ? (
            <TrainerAssignedMembersWorkspace
              locale={locale}
              accessToken={liveAuth.accessToken}
              permissions={liveAuth.permissions}
            />
          ) : (
            <>
              <SurfaceCard title={t.shell.trainerSubtitle}>
                <p className="text-sm text-[var(--text-secondary)]">{t.shell.foundationNotice}</p>
              </SurfaceCard>
              <EmptyState locale={locale} />
            </>
          )}
        </main>
      </div>
    </div>
  );
}
