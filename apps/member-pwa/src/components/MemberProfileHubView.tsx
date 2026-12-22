'use client';

import React from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  CreditCard,
  IdCard,
  QrCode,
  Target,
  TrendingUp,
  User,
} from 'lucide-react';
import { SurfaceCard } from '@gym/ui';

const GROWTH_HUB = [
  { label: 'Bench Press PR', value: '75 kg', progress: 75 },
  { label: 'Squat PR', value: '100 kg', progress: 68 },
  { label: 'Consistency Score', value: '88%', progress: 88 },
];

export function MemberProfileHubView() {
  return (
    <div className="mx-auto max-w-md space-y-4">
      {/* Member Identity */}
      <section className="flex items-center gap-3.5 rounded-3xl border border-[var(--brand-primary)]/40 bg-[var(--bg-surface)] p-5">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
          <User className="h-7 w-7" />
        </span>
        <div className="min-w-0">
          <p className="text-lg font-extrabold">Pavan</p>
          <p className="font-mono text-xs font-bold text-[var(--brand-primary)]">TFC-0001</p>
          <p className="text-[11px] text-[var(--text-secondary)]">pavantheking9883@gmail.com</p>
        </div>
      </section>

      {/* Member Target */}
      <SurfaceCard title="My Target" subtitle="Personal goal · Coach Shahir plan">
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
            <div className="flex items-center gap-1 text-[var(--brand-primary)]">
              <Target className="h-3.5 w-3.5" />
              <span className="font-bold">Goal</span>
            </div>
            <p className="mt-1 font-extrabold">Lean Six-Pack</p>
          </div>
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
            <p className="text-[var(--text-secondary)]">Target Weight</p>
            <p className="mt-1 font-extrabold">72 kg</p>
          </div>
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
            <p className="text-[var(--text-secondary)]">Daily Protein</p>
            <p className="mt-1 font-extrabold">140 g</p>
          </div>
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
            <p className="text-[var(--text-secondary)]">Weekly Sessions</p>
            <p className="mt-1 font-extrabold">5 Days</p>
          </div>
        </div>
      </SurfaceCard>

      {/* Quick Links: Attendance, Membership & Payments (cleanly inside Profile!) */}
      <div className="space-y-2">
        <Link
          href="/app/member/attendance"
          className="flex items-center justify-between rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition hover:border-[var(--brand-primary)]/50"
        >
          <div className="flex items-center gap-3">
            <QrCode className="h-5 w-5 text-[var(--brand-primary)]" />
            <div>
              <p className="text-xs font-extrabold">Attendance &amp; QR Check-In</p>
              <p className="text-[11px] text-[var(--text-secondary)]">Show QR pass &amp; monthly history</p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
        </Link>

        <Link
          href="/app/member/membership"
          className="flex items-center justify-between rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition hover:border-[var(--brand-primary)]/50"
        >
          <div className="flex items-center gap-3">
            <IdCard className="h-5 w-5 text-[var(--brand-primary)]" />
            <div>
              <p className="text-xs font-extrabold">My Membership</p>
              <p className="text-[11px] text-[var(--text-secondary)]">Active plan, card &amp; freeze requests</p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
        </Link>

        <Link
          href="/app/member/payments"
          className="flex items-center justify-between rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition hover:border-[var(--brand-primary)]/50"
        >
          <div className="flex items-center gap-3">
            <CreditCard className="h-5 w-5 text-[var(--brand-primary)]" />
            <div>
              <p className="text-xs font-extrabold">Payments &amp; Receipts</p>
              <p className="text-[11px] text-[var(--text-secondary)]">UPI proof &amp; ordinary receipts</p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
        </Link>
      </div>

      {/* Growth Hub */}
      <SurfaceCard title="Growth Hub" subtitle="Sample strength milestones & progress">
        <div className="space-y-3">
          {GROWTH_HUB.map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex justify-between text-xs font-bold">
                <span className="inline-flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  {item.label}
                </span>
                <span className="text-[var(--brand-primary)]">{item.value}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[var(--brand-primary)]"
                  style={{ width: `${item.progress}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </SurfaceCard>
    </div>
  );
}
