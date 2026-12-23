'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CalendarDays,
  ChevronRight,
  CreditCard,
  Dumbbell,
  IdCard,
  Phone,
  QrCode,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { getDictionary } from '@gym/localization';
import { SurfaceCard } from '@gym/ui';
import {
  getExpiryBucket,
  getSampleMemberRenewals,
  loadSentRenewalAlerts,
  markRenewalAlertSent,
} from '../lib/owner-expiry-data';
import { useAuthSession } from './AuthSessionProvider';
import { DailyRemindersCard } from './DailyRemindersCard';
import { EditableDietPlanCard } from './EditableDietPlanCard';
import { AdminMembersWorkspace } from './workspaces/AdminMembersWorkspace';
import { AdminRegistrationsWorkspace } from './workspaces/AdminRegistrationsWorkspace';

export interface AdminOwnerDashboardHubProps {
  workspace: 'admin' | 'owner';
}

const SAMPLE_OVERVIEW_METRICS = [
  { label: 'Active Members', value: '148', sub: 'Sample preview' },
  { label: 'Today Check-Ins', value: '62', sub: 'Sample preview' },
  { label: 'Pending UPI', value: '4', sub: 'Sample preview' },
  { label: 'Expiring (7d)', value: '9', sub: 'Sample preview' },
];

const SAMPLE_RECENT_ACTIVITY = [
  { title: 'Quarterly Transformation Renewal', detail: 'TFC-0001 · ₹4,000 · Verified', tag: 'PAID' },
  { title: 'Freeze Request Pending', detail: 'TFC-0014 · 7 days (Travel)', tag: 'PENDING' },
  { title: 'New Registration Request', detail: 'Walk-in inquiry · Pending approval', tag: 'NEW' },
  { title: 'QR Check-In Verified', detail: 'Morning Batch · 06:18 AM', tag: 'IN' },
];

export function AdminOwnerDashboardHub({ workspace }: AdminOwnerDashboardHubProps) {
  const { session, apiBaseUrl, locale } = useAuthSession();
  const dict = getDictionary(locale);
  const [activeTab, setActiveTab] = useState<
    'overview' | 'members' | 'registrations' | 'reminders'
  >('overview');
  const [sentAlerts, setSentAlerts] = useState<Record<string, string>>({});
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);

  const renewalMembers = useMemo(() => getSampleMemberRenewals(), []);
  const todayExpiring = useMemo(
    () => renewalMembers.filter((m) => getExpiryBucket(m.daysUntilExpiry) === 'TODAY'),
    [renewalMembers],
  );
  const soonExpiring = useMemo(
    () => renewalMembers.filter((m) => getExpiryBucket(m.daysUntilExpiry) === 'SOON'),
    [renewalMembers],
  );
  const totalDueRenewals = todayExpiring.length + soonExpiring.length;

  useEffect(() => {
    setSentAlerts(loadSentRenewalAlerts());
  }, []);

  function handleSendRenewalAlert(memberId: string, fullName: string, expiryLabel: string) {
    const next = markRenewalAlertSent(memberId);
    setSentAlerts(next);
    setAlertFeedback(
      `Renewal alert queued for ${fullName} (${expiryLabel}).`,
    );
  }

  const basePath = workspace === 'owner' ? '/app/owner' : '/app/admin';
  const canReadFinancial = session.permissions.includes('report:read_financial');
  const canManageSettings = session.permissions.includes('gym:settings_write');
  const canReadExercises = session.permissions.includes('workout:read');

  const featureCards = [
    {
      key: 'members',
      title: 'Members & Registrations',
      subtitle: 'Directory, lifecycle, trainer assignment & approvals',
      stat: '148 Active · 3 Pending',
      icon: <Users className="h-5 w-5 text-[var(--brand-primary)]" />,
      action: () => setActiveTab('members'),
      href: null as string | null,
    },
    {
      key: 'memberships',
      title: 'Memberships',
      subtitle: 'Plans, renewals, expiry filters & freeze approvals',
      stat: '3 Plans · 9 Expiring',
      icon: <IdCard className="h-5 w-5 text-[var(--brand-primary)]" />,
      action: null,
      href: `${basePath}/memberships`,
    },
    {
      key: 'attendance',
      title: 'Attendance Operations',
      subtitle: 'QR scanner, staff-assist check-in & daily report',
      stat: '62 Today · 18 Inside',
      icon: <QrCode className="h-5 w-5 text-[var(--brand-primary)]" />,
      action: null,
      href: `${basePath}/attendance`,
    },
    {
      key: 'payments',
      title: canReadFinancial ? 'Payments & Revenue' : 'Payment Verification',
      subtitle: canReadFinancial
        ? 'Manual UPI queue, UPI config & revenue report'
        : 'Manual UPI verification & ordinary receipts',
      stat: canReadFinancial ? '₹1.84L Month · 4 Pending' : '4 Pending Proofs',
      icon: <CreditCard className="h-5 w-5 text-[var(--brand-primary)]" />,
      action: null,
      href: `${basePath}/payments`,
    },
    ...(canReadExercises
      ? [
          {
            key: 'workout-schedule',
            title: 'Workout Schedule Planner',
            subtitle: 'Day / Week / Month calendar, Single & Combination schedules',
            stat: 'Live Calendar · Asia/Kolkata',
            icon: <CalendarDays className="h-5 w-5 text-[var(--brand-primary)]" />,
            action: null,
            href: `${basePath}/workout-schedule`,
          },
          {
            key: 'exercises',
            title: 'Exercise Library',
            subtitle: 'Draft/publish exercises, muscle groups & 9:16 videos',
            stat: '6 Muscle Groups',
            icon: <Dumbbell className="h-5 w-5 text-[var(--brand-primary)]" />,
            action: null,
            href: '/app/trainer/exercises',
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      {/* Top Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3.5 py-2 text-xs font-bold transition ${
            activeTab === 'overview'
              ? 'bg-[var(--brand-primary)] text-black'
              : 'border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Overview</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('members')}
          className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3.5 py-2 text-xs font-bold transition ${
            activeTab === 'members'
              ? 'bg-[var(--brand-primary)] text-black'
              : 'border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>{dict.adminNav.members}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('registrations')}
          className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3.5 py-2 text-xs font-bold transition ${
            activeTab === 'registrations'
              ? 'bg-[var(--brand-primary)] text-black'
              : 'border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]'
          }`}
        >
          <UserCheck className="h-4 w-4" />
          <span>{dict.registrations.navTitle}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reminders')}
          className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-3.5 py-2 text-xs font-bold transition ${
            activeTab === 'reminders'
              ? 'bg-[var(--brand-primary)] text-black'
              : 'border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]'
          }`}
        >
          <Bell className="h-4 w-4" />
          <span>Diet &amp; Reminders</span>
        </button>
      </div>

      {activeTab === 'overview' ? (
        <div className="space-y-4">
          {alertFeedback ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-300"
            >
              {alertFeedback}
            </div>
          ) : null}

          {/* Renewal Alert Summary Box — Clickable to open Memberships with Expiring filter */}
          <Link
            href={`${basePath}/memberships?filter=expiring`}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--brand-primary)]/50 bg-[var(--brand-primary)]/10 p-4 transition hover:bg-[var(--brand-primary)]/15"
          >
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--brand-primary)]">
                <BellRing className="h-4 w-4" />
                Membership Renewals Due
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="rounded-full border border-rose-500/50 bg-rose-500/20 px-2.5 py-0.5 text-rose-200">
                  Today: {todayExpiring.length}
                </span>
                <span className="rounded-full border border-amber-500/50 bg-amber-500/20 px-2.5 py-0.5 text-amber-200">
                  Next 2 Days: {soonExpiring.length}
                </span>
                <span className="text-[var(--text-primary)]">
                  Total Due: {totalDueRenewals}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Tap to open Memberships with expiry filter, batch counts &amp; renewal alerts
              </p>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />
          </Link>

          {/* RED: Expiring TODAY */}
          <section className="space-y-2.5 rounded-2xl border border-rose-500/50 bg-rose-500/10 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-rose-300">
                <AlertTriangle className="h-4 w-4" />
                Expiring Today ({todayExpiring.length})
              </h2>
              <Link
                href={`${basePath}/memberships?filter=today`}
                className="text-[11px] font-bold text-rose-200 underline"
              >
                View All
              </Link>
            </div>
            <div className="space-y-2">
              {todayExpiring.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-black/50 p-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-extrabold text-white">
                      {m.fullName}{' '}
                      <span className="font-mono text-[10px] text-rose-300">({m.memberCode})</span>
                    </p>
                    <p className="inline-flex items-center gap-1 text-[11px] text-neutral-300">
                      <Phone className="h-3 w-3 text-rose-300" />
                      {m.phone} · {m.batch}
                    </p>
                    <p className="text-[10px] font-bold text-rose-300">
                      {m.planName} · ₹{m.amountRupees.toLocaleString('en-IN')} · {m.expiryLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSendRenewalAlert(m.id, m.fullName, m.expiryLabel)}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition ${
                      sentAlerts[m.id]
                        ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'bg-rose-500 text-white hover:brightness-110'
                    }`}
                  >
                    {sentAlerts[m.id] ? `Sent (${sentAlerts[m.id]})` : 'Send Renewal Alert'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* ORANGE: Expiring Tomorrow / Day After Tomorrow */}
          <section className="space-y-2.5 rounded-2xl border border-orange-500/50 bg-orange-500/10 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-orange-300">
                <AlertTriangle className="h-4 w-4" />
                Expiring Tomorrow / Day After ({soonExpiring.length})
              </h2>
              <Link
                href={`${basePath}/memberships?filter=soon`}
                className="text-[11px] font-bold text-orange-200 underline"
              >
                View All
              </Link>
            </div>
            <div className="space-y-2">
              {soonExpiring.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-500/40 bg-black/50 p-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-extrabold text-white">
                      {m.fullName}{' '}
                      <span className="font-mono text-[10px] text-orange-300">
                        ({m.memberCode})
                      </span>
                    </p>
                    <p className="inline-flex items-center gap-1 text-[11px] text-neutral-300">
                      <Phone className="h-3 w-3 text-orange-300" />
                      {m.phone} · {m.batch}
                    </p>
                    <p className="text-[10px] font-bold text-orange-300">
                      {m.planName} · ₹{m.amountRupees.toLocaleString('en-IN')} · {m.expiryLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSendRenewalAlert(m.id, m.fullName, m.expiryLabel)}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition ${
                      sentAlerts[m.id]
                        ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'bg-orange-500 text-black hover:brightness-110'
                    }`}
                  >
                    {sentAlerts[m.id] ? `Sent (${sentAlerts[m.id]})` : 'Send Renewal Alert'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Sample KPI Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {SAMPLE_OVERVIEW_METRICS.map((m) => (
              <div
                key={m.label}
                className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5"
              >
                <p className="text-[11px] font-semibold text-[var(--text-secondary)]">{m.label}</p>
                <p className="mt-1 text-2xl font-extrabold text-[var(--brand-primary)]">{m.value}</p>
                <p className="text-[10px] text-[var(--text-secondary)]">{m.sub}</p>
              </div>
            ))}
          </div>

          {/* All 5 Feature Entry Cards */}
          <div className="grid gap-3 md:grid-cols-2">
            {featureCards.map((card) => {
              const content = (
                <div className="flex w-full items-center justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)]/15">
                      {card.icon}
                    </span>
                    <div className="min-w-0 text-left">
                      <p className="text-sm font-extrabold">{card.title}</p>
                      <p className="text-[11px] text-[var(--text-secondary)]">{card.subtitle}</p>
                      <p className="mt-1 font-mono text-[10px] font-bold text-[var(--brand-primary)]">
                        {card.stat}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                </div>
              );

              if (card.href) {
                return (
                  <Link
                    key={card.key}
                    href={card.href}
                    className="flex rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition hover:border-[var(--brand-primary)]/50"
                  >
                    {content}
                  </Link>
                );
              }

              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={card.action ?? undefined}
                  className="flex w-full rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition hover:border-[var(--brand-primary)]/50"
                >
                  {content}
                </button>
              );
            })}
          </div>

          {/* Recent Operations Preview (Clearly Labelled Sample Data) */}
          <SurfaceCard
            title="Recent Operations"
            subtitle="Sample preview activity — open each feature above for live backend records"
          >
            <div className="space-y-2 text-xs">
              {SAMPLE_RECENT_ACTIVITY.map((item) => (
                <div
                  key={item.title}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3"
                >
                  <div>
                    <p className="font-bold">{item.title}</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">{item.detail}</p>
                  </div>
                  <span className="rounded-full bg-[var(--brand-primary)]/15 px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--brand-primary)]">
                    {item.tag}
                  </span>
                </div>
              ))}
            </div>
          </SurfaceCard>

          {(canReadFinancial || canManageSettings) && (
            <div className="rounded-xl border border-[var(--brand-primary)]/30 bg-[var(--brand-primary)]/10 px-3.5 py-2.5 text-[11px] text-[var(--text-primary)]">
              Owner privileges active: Financial revenue reports, Gym UPI config, and exceptional
              refund approvals are enabled.
            </div>
          )}
        </div>
      ) : activeTab === 'members' ? (
        <div id="members">
          <AdminMembersWorkspace
            locale={locale}
            accessToken={session.accessToken}
            permissions={session.permissions}
            apiBaseUrl={apiBaseUrl}
          />
        </div>
      ) : activeTab === 'reminders' ? (
        <div className="space-y-4">
          <EditableDietPlanCard editorRole="OWNER" showCheckboxes={false} />
          <DailyRemindersCard allowAdminEdit />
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
    </div>
  );
}
