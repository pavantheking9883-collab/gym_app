'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bell,
  Calendar,
  CreditCard,
  Dumbbell,
  RefreshCw,
  TrendingUp,
  User,
  Utensils,
} from 'lucide-react';
import { GymApiClient } from '@gym/api-client';
import type { Locale, SafeMemberProfileDto } from '@gym/types';
import { AthleticButton, QuickActionTile, SurfaceCard } from '@gym/ui';
import type { MemberCopy } from '../data/member-preview-data';
import { getQuoteAtOffset } from '../data/motivational-quotes';
import {
  createDeduplicatedProfileFetcher,
  extractMemberDashboardSummary,
} from '../lib/member-dashboard';
import { useAuthSession } from './AuthSessionProvider';

export interface MemberHomeViewProps {
  locale: Locale;
  copy: MemberCopy;
}

type DashboardLoadStatus = 'loading' | 'loaded' | 'empty' | 'error';

export function MemberHomeView({ locale, copy }: MemberHomeViewProps) {
  const router = useRouter();
  const { session, apiBaseUrl, handleUnauthorized } = useAuthSession();
  const [quoteOffset, setQuoteOffset] = useState(0);
  const dailyQuote = getQuoteAtOffset(locale, quoteOffset);

  const [loadStatus, setLoadStatus] = useState<DashboardLoadStatus>('loading');
  const [profile, setProfile] = useState<SafeMemberProfileDto | null>(null);
  const [errorKind, setErrorKind] = useState<'network' | 'server' | null>(null);
  const [serverErrorMsg, setServerErrorMsg] = useState<string | null>(null);

  const localeRef = useRef(locale);
  localeRef.current = locale;
  const tokenRef = useRef(session.accessToken);
  tokenRef.current = session.accessToken;
  const mountedRef = useRef(true);

  const loaderRef = useRef(
    createDeduplicatedProfileFetcher(() => {
      const client = new GymApiClient({
        baseUrl: apiBaseUrl,
        getLocale: () => localeRef.current,
        getAccessToken: () => tokenRef.current,
      });
      return client.getMyProfile();
    }),
  );

  const loadDashboardProfile = useCallback(async () => {
    if (!tokenRef.current) return;
    const seq = loaderRef.current.nextSeq();
    setLoadStatus('loading');
    setErrorKind(null);
    setServerErrorMsg(null);

    const outcome = await loaderRef.current.fetchOnce();
    if (!mountedRef.current || !loaderRef.current.isLatest(seq)) {
      return;
    }

    if (outcome.status === 'unauthorized') {
      handleUnauthorized();
      return;
    }
    if (outcome.status === 'empty') {
      setProfile(null);
      setLoadStatus('empty');
      return;
    }
    if (outcome.status === 'error') {
      setProfile(null);
      setLoadStatus('error');
      setErrorKind(outcome.error.kind === 'network_error' ? 'network' : 'server');
      setServerErrorMsg(outcome.error.message);
      return;
    }

    setProfile(outcome.profile);
    setLoadStatus('loaded');
  }, [handleUnauthorized]);

  useEffect(() => {
    mountedRef.current = true;
    if (session.accessToken) {
      void loadDashboardProfile();
    }
    return () => {
      mountedRef.current = false;
    };
  }, [loadDashboardProfile, session.accessToken]);

  const summary = profile ? extractMemberDashboardSummary(profile) : null;

  return (
    <div className="space-y-4">
      {/* Seamless Full-Bleed Hero + Overlaid Brand Header */}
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
              <Link
                href="/app/member/profile"
                aria-label={copy.qaProfile}
                className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--brand-primary)]/70 bg-[var(--bg-surface-elevated)] text-white"
              >
                <User className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {/* Daily Rotating Motivational Quote */}
          <div className="max-w-[68%] space-y-3 pb-2">
            <div>
              <h1 className="text-[28px] font-extrabold leading-[1.08] tracking-tight text-white sm:text-3xl">
                {dailyQuote.line1}
                <span className="block text-[var(--brand-primary)]">{dailyQuote.line2}</span>
              </h1>
              <p className="mt-1.5 text-xs font-medium text-gray-300">{dailyQuote.tagline}</p>
            </div>
            <AthleticButton variant="primary" onClick={() => router.push('/app/member/workout')}>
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

      {/* Authenticated Member Identity & Account Summary (Live GET /api/v1/members/me) */}
      <SurfaceCard title={copy.dashboardProfileTitle}>
        {loadStatus === 'loading' ? (
          <div
            role="status"
            className="flex min-h-[88px] items-center text-xs text-[var(--text-secondary)]"
          >
            {copy.profileLoading}
          </div>
        ) : loadStatus === 'empty' ? (
          <div className="flex min-h-[88px] flex-col justify-center gap-2 text-xs text-[var(--text-secondary)]">
            <p className="font-bold text-[var(--text-primary)]">{copy.profileEmptyTitle}</p>
            <p>{copy.profileEmptyDesc}</p>
          </div>
        ) : loadStatus === 'error' ? (
          <div className="space-y-3 text-xs">
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                {errorKind === 'network'
                  ? copy.profileNetworkError
                  : serverErrorMsg || copy.profileServerError}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadDashboardProfile()}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] px-3.5 py-2 font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{copy.profileRetryBtn}</span>
            </button>
          </div>
        ) : summary ? (
          <div className="space-y-3 text-xs">
            {summary.accountStatus === 'ONBOARDING' ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-200">
                {copy.profileOnboardingConsentNotice}
              </div>
            ) : null}

            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
                <dt className="text-[var(--text-secondary)]">{copy.dashboardMemberNameLabel}</dt>
                <dd className="mt-0.5 truncate font-bold text-[var(--text-primary)]">
                  {summary.fullName}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
                <dt className="text-[var(--text-secondary)]">{copy.memberCodeLabel}</dt>
                <dd className="mt-0.5 font-mono font-bold text-[var(--brand-primary)]">
                  {summary.memberCode}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
                <dt className="text-[var(--text-secondary)]">{copy.accountStatusLabel}</dt>
                <dd className="mt-0.5 font-bold text-[var(--text-primary)]">
                  {summary.accountStatus}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
                <dt className="text-[var(--text-secondary)]">{copy.membershipStatusLabel}</dt>
                <dd className="mt-0.5 font-bold text-[var(--text-secondary)]">
                  {copy.notYetAvailable}
                </dd>
              </div>
            </dl>

            <div>
              <Link
                href="/app/member/profile"
                className="inline-flex items-center gap-1 font-semibold text-[var(--brand-primary)] hover:underline"
              >
                <span>{copy.dashboardEditProfileLink}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        ) : null}
      </SurfaceCard>

      {/* Quick Actions */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{copy.quickActions}</h2>
          <Link
            href="/app/member/workout"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-primary)]"
          >
            <span>{copy.seeAll}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-4 gap-2">
          <QuickActionTile
            icon={<Dumbbell className="h-5 w-5" />}
            label={copy.qaWorkouts}
            onClick={() => router.push('/app/member/workout')}
          />
          <QuickActionTile
            icon={<TrendingUp className="h-5 w-5" />}
            label={copy.qaProgress}
            onClick={() => router.push('/app/member/trackers')}
          />
          <QuickActionTile
            icon={<Utensils className="h-5 w-5" />}
            label={copy.qaNutrition}
            onClick={() => router.push('/app/member/nutrition')}
          />
          <QuickActionTile
            icon={<User className="h-5 w-5" />}
            label={copy.qaProfile}
            onClick={() => router.push('/app/member/profile')}
          />
        </div>
      </section>

      {/* Unimplemented Backend Modules — Explicit "Not yet available" States */}
      <div className="grid gap-4 md:grid-cols-2">
        <SurfaceCard title={copy.membershipTitle} subtitle={copy.notYetAvailable}>
          <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
            <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
            <p>{copy.membershipUnavailableDesc}</p>
          </div>
        </SurfaceCard>

        <SurfaceCard title={copy.yourProgress} subtitle={copy.notYetAvailable}>
          <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
            <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
            <p>{copy.attendanceUnavailableDesc}</p>
          </div>
        </SurfaceCard>

        <SurfaceCard title={copy.todaysWorkout} subtitle={copy.notYetAvailable}>
          <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
            <Dumbbell className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
            <p>{copy.workoutUnavailableDesc}</p>
          </div>
        </SurfaceCard>

        <SurfaceCard title={copy.dashboardNutritionTitle} subtitle={copy.notYetAvailable}>
          <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
            <Utensils className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
            <p>{copy.nutritionUnavailableDesc}</p>
          </div>
        </SurfaceCard>

        <SurfaceCard title={copy.dashboardTrackersTitle} subtitle={copy.notYetAvailable}>
          <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
            <Activity className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
            <p>{copy.trackersUnavailableDesc}</p>
          </div>
        </SurfaceCard>

        <SurfaceCard title={copy.upcomingSession} subtitle={copy.notYetAvailable}>
          <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
            <p>{copy.sessionUnavailableDesc}</p>
          </div>
        </SurfaceCard>
      </div>

      <SurfaceCard title={copy.announcementsTitle} subtitle={copy.notYetAvailable}>
        <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
          <p>{copy.announcementsUnavailableDesc}</p>
        </div>
      </SurfaceCard>
    </div>
  );
}
