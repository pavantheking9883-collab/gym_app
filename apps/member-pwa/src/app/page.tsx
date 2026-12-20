'use client';

import React from 'react';
import Link from 'next/link';
import {
  Apple,
  Award,
  Dumbbell,
  Flame,
  HeartPulse,
  MapPin,
  Megaphone,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { getDictionary } from '@gym/localization';
import { FoundationControls, SurfaceCard } from '@gym/ui';
import { useAuthSession } from '../components/AuthSessionProvider';
import { resolveWorkspaceRouteForRoles } from '../lib/unified-auth';

export default function PublicHomepage() {
  const { session, locale, theme, toggleLocale, toggleTheme } = useAuthSession();
  const t = getDictionary(locale).unifiedPwa;
  const workspaceRoute = session.accessToken ? resolveWorkspaceRouteForRoles(session.roles) : null;

  const sections = [
    {
      id: 'facilities',
      icon: <Dumbbell className="h-4 w-4 text-[var(--brand-primary)]" />,
      title: t.sectionFacilitiesTitle,
      body: t.sectionFacilitiesBody,
    },
    {
      id: 'trainers',
      icon: <Users className="h-4 w-4 text-[var(--brand-primary)]" />,
      title: t.sectionTrainersTitle,
      body: t.sectionTrainersBody,
    },
    {
      id: 'diet',
      icon: <Apple className="h-4 w-4 text-[var(--brand-primary)]" />,
      title: t.sectionDietTitle,
      body: t.sectionDietBody,
    },
    {
      id: 'plans',
      icon: <Award className="h-4 w-4 text-[var(--brand-primary)]" />,
      title: t.sectionPlansTitle,
      body: t.sectionPlansBody,
    },
    {
      id: 'owner',
      icon: <ShieldCheck className="h-4 w-4 text-[var(--brand-primary)]" />,
      title: t.sectionOwnerTitle,
      body: t.sectionOwnerBody,
    },
    {
      id: 'announcements',
      icon: <Megaphone className="h-4 w-4 text-[var(--brand-primary)]" />,
      title: t.sectionAnnouncementsTitle,
      body: t.sectionAnnouncementsBody,
    },
    {
      id: 'contact',
      icon: <MapPin className="h-4 w-4 text-[var(--brand-primary)]" />,
      title: t.sectionContactTitle,
      body: t.sectionContactBody,
    },
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
              <Dumbbell className="h-5 w-5" />
            </span>
            <span className="text-base font-extrabold tracking-tight">
              TFC <span className="text-[var(--brand-primary)]">I</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <FoundationControls
              locale={locale}
              theme={theme}
              onToggleLocale={toggleLocale}
              onToggleTheme={toggleTheme}
            />
            {workspaceRoute ? (
              <Link
                href={workspaceRoute}
                className="rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-bold text-black"
              >
                {t.openWorkspaceBtn}
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bg-surface-elevated)]"
                >
                  {t.loginBtn}
                </Link>
                <Link
                  href="/register"
                  className="rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-bold text-black"
                >
                  {t.registerBtn}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {/* Hero / Gym Introduction */}
        <section className="relative overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 md:p-10">
          <div className="grid items-center gap-6 md:grid-cols-2">
            <div className="space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/10 px-3 py-1 text-[11px] font-bold text-[var(--brand-primary)]">
                <Sparkles className="h-3.5 w-3.5" />
                {t.homeHeroBadge}
              </span>
              <h1 className="text-2xl font-extrabold tracking-tight md:text-4xl">
                {t.homeHeroTitle}
              </h1>
              <p className="text-sm text-[var(--text-secondary)]">{t.homeHeroSubtitle}</p>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/login"
                  className="rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-5 py-2.5 text-xs font-bold text-black"
                >
                  {t.loginBtn}
                </Link>
                <Link
                  href="/register"
                  className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-5 py-2.5 text-xs font-semibold hover:bg-[var(--bg-surface-elevated)]"
                >
                  {t.registerBtn}
                </Link>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)]">
              <img
                src="/images/hero-athlete.jpg"
                alt="TFC I Gym training"
                className="h-56 w-full object-cover md:h-72"
              />
            </div>
          </div>
        </section>

        {/* Workout Programs — Two Modes Only */}
        <SurfaceCard title={t.sectionWorkoutsTitle} subtitle={t.sectionWorkoutsBody}>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-[var(--brand-primary)]/30 bg-[var(--bg-surface-elevated)] p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--brand-primary)]">
                <Flame className="h-4 w-4" />
                <span>{t.strengthModeLabel}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.strengthModeBody}</p>
            </div>
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <HeartPulse className="h-4 w-4 text-[var(--brand-primary)]" />
                <span>{t.recoveryModeLabel}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.recoveryModeBody}</p>
            </div>
          </div>
        </SurfaceCard>

        {/* Public Placeholder Sections */}
        <div className="grid gap-4 md:grid-cols-2">
          {sections.map((section) => (
            <SurfaceCard key={section.id} title={section.title}>
              <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
                <span className="mt-0.5 shrink-0">{section.icon}</span>
                <p>{section.body}</p>
              </div>
            </SurfaceCard>
          ))}
        </div>
      </main>
    </div>
  );
}
