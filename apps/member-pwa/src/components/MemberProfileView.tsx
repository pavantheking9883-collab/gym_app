'use client';

import React from 'react';
import { Receipt, Settings, ShieldCheck, Target, User } from 'lucide-react';
import type { Locale, ThemeMode } from '@gym/types';
import { FoundationControls, MembershipPassCard, RbacMfaPreviewPanel } from '@gym/ui';
import type { MemberCopy } from '../data/member-preview-data';

export interface MemberProfileViewProps {
  copy: MemberCopy;
  locale: Locale;
  theme: ThemeMode;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onOpenQrSheet: () => void;
}

export function MemberProfileView({
  copy,
  locale,
  theme,
  onToggleLocale,
  onToggleTheme,
  onOpenQrSheet,
}: MemberProfileViewProps) {
  return (
    <div className="space-y-4">
      {/* Membership Card */}
      <MembershipPassCard
        planName="Quarterly Strength Pass"
        statusLabel="ACTIVE"
        expiresLabel="Valid until 31 Mar 2027"
        memberCode="IP-2041"
        qrActionLabel={copy.qrCheckIn}
        onOpenQr={onOpenQrSheet}
      />

      {/* Personal Information */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center gap-2">
          <User className="h-4 w-4 text-[var(--brand-primary)]" />
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{copy.personalInfoTitle}</h2>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
            <dt className="text-[var(--text-secondary)]">Member</dt>
            <dd className="mt-0.5 font-bold text-[var(--text-primary)]">Arjun Reddy</dd>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
            <dt className="text-[var(--text-secondary)]">Home Branch</dt>
            <dd className="mt-0.5 font-bold text-[var(--text-primary)]">Main Gym</dd>
          </div>
        </dl>
      </section>

      {/* Goals & Preferences */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center gap-2">
          <Target className="h-4 w-4 text-[var(--brand-primary)]" />
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{copy.goalsTitle}</h2>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-1 font-medium text-[var(--text-primary)]">
            Lean Muscle Gain
          </span>
          <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-1 font-medium text-[var(--text-primary)]">
            5 Workouts / Week
          </span>
          <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-1 font-medium text-[var(--text-primary)]">
            160g Protein / Day
          </span>
        </div>
      </section>

      {/* Payment History (Ordinary Commercial Receipts — DEC-M2-04 Unregistered) */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center gap-2">
          <Receipt className="h-4 w-4 text-[var(--brand-primary)]" />
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            {copy.paymentHistoryTitle}
          </h2>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-surface-elevated)] p-3 text-xs">
          <div className="min-w-0">
            <p className="truncate font-bold text-[var(--text-primary)]">
              Quarterly Strength Pass · RCPT-2026-0142
            </p>
            <p className="text-[var(--text-secondary)]">UPI Verified · 01 Jan 2026</p>
          </div>
          <span className="tabular-nums shrink-0 font-extrabold text-[var(--brand-primary)]">
            ₹4,500
          </span>
        </div>
      </section>

      {/* Settings & Theme Controls */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-[var(--brand-primary)]" />
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {copy.preferencesTitle}
            </h2>
          </div>
          <FoundationControls
            locale={locale}
            theme={theme}
            onToggleLocale={onToggleLocale}
            onToggleTheme={onToggleTheme}
          />
        </div>
      </section>

      {/* Preserved M2-B5 RBAC & Session Security Preview */}
      <details className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <summary className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
          <ShieldCheck className="h-4 w-4 text-[var(--brand-primary)]" />
          <span>{copy.securityPreviewTitle}</span>
        </summary>
        <div className="mt-3">
          <RbacMfaPreviewPanel surface="member" activeSection="profile" />
        </div>
      </details>
    </div>
  );
}
