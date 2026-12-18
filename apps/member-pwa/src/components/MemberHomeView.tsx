'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar,
  Droplets,
  Dumbbell,
  Flame,
  MapPin,
  Moon,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import type { Locale } from '@gym/types';
import {
  AthleticButton,
  MembershipPassCard,
  ProgressRing,
  QuickActionTile,
  WorkoutProgramCard,
} from '@gym/ui';
import type { MemberCopy } from '../data/member-preview-data';
import { getQuoteAtOffset } from '../data/motivational-quotes';

export interface MemberHomeViewProps {
  locale: Locale;
  copy: MemberCopy;
  sessionConfirmed: boolean;
  onToggleConfirmSession: () => void;
  onNavigateTab: (tab: 'workout' | 'nutrition' | 'trackers' | 'profile') => void;
  onOpenQrSheet: () => void;
}

export function MemberHomeView({
  locale,
  copy,
  sessionConfirmed,
  onToggleConfirmSession,
  onNavigateTab,
  onOpenQrSheet,
}: MemberHomeViewProps) {
  const [quoteOffset, setQuoteOffset] = useState(0);
  const dailyQuote = getQuoteAtOffset(locale, quoteOffset);

  return (
    <div className="space-y-4">
      {/* Seamless Full-Bleed Hero + Overlaid Brand Header (Matches Reference) */}
      <section className="relative -mx-4 -mt-4 overflow-hidden bg-[#0b0d12]">
        <img
          src="/images/hero-athlete.jpg"
          alt="TFC I strength athlete"
          className="h-[310px] w-full object-cover object-right sm:h-[340px]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0b0d12] via-[#0b0d12]/80 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0b0d12]/70 via-transparent to-[#0b0d12]" />

        <div className="absolute inset-0 flex flex-col justify-between p-4 pt-3.5">
          {/* Overlaid Top Brand Bar */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--brand-primary)]">
                <Dumbbell className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-lg font-extrabold leading-none tracking-tight text-white">
                  TFC <span className="text-[var(--brand-primary)]">I</span>
                </p>
                <p className="mt-0.5 truncate text-[9px] font-bold tracking-[0.14em] text-gray-300">
                  {copy.brandSub}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenQrSheet}
                aria-label={copy.qrCheckIn}
                className="flex h-9 w-9 items-center justify-center rounded-full text-white transition hover:text-[var(--brand-primary)]"
              >
                <Bell className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('profile')}
                aria-label="Open profile"
                className="h-9 w-9 overflow-hidden rounded-full border-2 border-[var(--brand-primary)]/70 bg-[var(--bg-surface-elevated)]"
              >
                <img
                  src="/images/member-avatar.jpg"
                  alt="Member profile"
                  className="h-full w-full object-cover"
                />
              </button>
            </div>
          </div>

          {/* Daily Rotating Motivational Quote + Start Workout Pill */}
          <div className="max-w-[68%] space-y-3 pb-2">
            <div>
              <h1 className="text-[28px] font-extrabold leading-[1.08] tracking-tight text-white sm:text-3xl">
                {dailyQuote.line1}
                <span className="block text-[var(--brand-primary)]">{dailyQuote.line2}</span>
              </h1>
              <p className="mt-1.5 text-xs font-medium text-gray-300">{dailyQuote.tagline}</p>
            </div>
            <AthleticButton variant="primary" onClick={() => onNavigateTab('workout')}>
              <span>{copy.heroCta}</span>
              <ArrowRight className="h-4 w-4" />
            </AthleticButton>
          </div>

          {/* 3-Dot Daily Quote Carousel Indicator */}
          <div className="flex items-center justify-center gap-2 pb-1">
            {[0, 1, 2].map((dot) => (
              <button
                key={dot}
                type="button"
                onClick={() => setQuoteOffset(dot)}
                aria-label={`Motivation quote ${dot + 1}`}
                className={`h-2 w-2 rounded-full transition ${
                  quoteOffset === dot
                    ? 'w-2.5 bg-[var(--brand-primary)]'
                    : 'bg-white/35 hover:bg-white/60'
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Quick Actions */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">{copy.quickActions}</h3>
          <button
            type="button"
            onClick={() => onNavigateTab('workout')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-primary)]"
          >
            <span>{copy.seeAll}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          <QuickActionTile
            icon={<Dumbbell className="h-5 w-5" />}
            label={copy.qaWorkouts}
            onClick={() => onNavigateTab('workout')}
          />
          <QuickActionTile
            icon={<TrendingUp className="h-5 w-5" />}
            label={copy.qaProgress}
            onClick={() => onNavigateTab('trackers')}
          />
          <QuickActionTile
            icon={<Utensils className="h-5 w-5" />}
            label={copy.qaNutrition}
            onClick={() => onNavigateTab('nutrition')}
          />
          <QuickActionTile
            icon={<Calendar className="h-5 w-5" />}
            label={copy.qaBook}
            onClick={onToggleConfirmSession}
          />
        </div>
      </section>

      {/* Membership Status + Prominent QR Attendance */}
      <MembershipPassCard
        planName="Quarterly Strength Pass"
        statusLabel="ACTIVE"
        expiresLabel="Valid until 31 Mar 2027"
        memberCode="TFC-2041"
        qrActionLabel={copy.qrCheckIn}
        onOpenQr={onOpenQrSheet}
      />

      {/* Weekly Progress + Streak */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[var(--brand-primary)]" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{copy.yourProgress}</h3>
          </div>
          <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
            {copy.thisWeek}
          </span>
        </div>
        <div className="flex items-center gap-4">
          <ProgressRing percent={78} size={82} strokeWidth={8} accent="success" />
          <div className="grid flex-1 grid-cols-2 gap-3">
            <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-2.5">
              <span className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                <Dumbbell className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                {copy.workoutsLabel}
              </span>
              <span className="tabular-nums mt-1 block text-base font-extrabold text-[var(--text-primary)]">
                4 / 5
              </span>
            </div>
            <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-2.5">
              <span className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                <Flame className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                {copy.caloriesLabel}
              </span>
              <span className="tabular-nums mt-1 block text-base font-extrabold text-[var(--text-primary)]">
                2,480 kcal
              </span>
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--brand-primary)]">
            <Flame className="h-4 w-4" />
            {copy.streakLabel}
          </span>
          <span className="text-[var(--text-secondary)]">Next milestone: 14 days</span>
        </div>
      </section>

      {/* Today's Workout */}
      <WorkoutProgramCard
        title="Upper Body Hypertrophy"
        modeLabel={copy.todaysWorkout}
        modeTone="strength"
        meta="45 min · 5 exercises · Coach Vikram"
        progressPercent={40}
        ctaLabel={copy.heroCta}
        onSelect={() => onNavigateTab('workout')}
      />

      {/* Water & Sleep Summary */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">{copy.waterSleepTitle}</h3>
          <button
            type="button"
            onClick={() => onNavigateTab('trackers')}
            className="text-xs font-semibold text-[var(--brand-primary)]"
          >
            {copy.viewAll}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
            <span className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <Droplets className="h-4 w-4 text-[var(--status-info)]" />
              {copy.waterLabel}
            </span>
            <p className="tabular-nums mt-1 text-base font-extrabold text-[var(--text-primary)]">
              2.4 / 3.5 L
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
            <span className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <Moon className="h-4 w-4 text-[var(--brand-primary)]" />
              {copy.sleepLabel}
            </span>
            <p className="tabular-nums mt-1 text-base font-extrabold text-[var(--text-primary)]">
              7.2 / 8.0 hrs
            </p>
          </div>
        </div>
      </section>

      {/* Upcoming Session */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
            <Calendar className="h-4 w-4 text-[var(--brand-primary)]" />
            {copy.upcomingSession}
          </span>
          <span className="text-xs font-semibold text-[var(--brand-primary)]">{copy.viewAll}</span>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-surface-elevated)] p-3">
          <div className="min-w-0">
            <p className="text-[11px] text-[var(--text-secondary)]">Tomorrow · 7:00 AM</p>
            <p className="truncate text-sm font-bold text-[var(--text-primary)]">
              Strength Training
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
              <MapPin className="h-3 w-3" /> Main Gym
            </p>
          </div>
          <AthleticButton
            variant={sessionConfirmed ? 'secondary' : 'primary'}
            onClick={onToggleConfirmSession}
          >
            {sessionConfirmed ? copy.confirmed : copy.confirm}
          </AthleticButton>
        </div>
      </section>

      {/* Announcements & Reminders */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
          <Bell className="h-4 w-4 text-[var(--brand-primary)]" />
          <span>{copy.announcementsTitle}</span>
        </div>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Sunday 6:30 AM Mobility &amp; Recovery Workshop open for all active members. Bring a towel
          and water bottle.
        </p>
      </section>
    </div>
  );
}
