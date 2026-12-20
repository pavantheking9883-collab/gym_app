'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  QrCode,
  Receipt,
  RefreshCw,
  Settings,
  ShieldCheck,
  User,
} from 'lucide-react';
import { GymApiClient } from '@gym/api-client';
import type { Locale, SafeMemberProfileDto, ThemeMode } from '@gym/types';
import { FoundationControls, RbacMfaPreviewPanel, SurfaceCard } from '@gym/ui';
import type { MemberCopy } from '../data/member-preview-data';
import {
  type MemberProfileFormValues,
  buildValidatedProfileUpdatePayload,
  classifyMemberProfileApiError,
  toMemberProfileFormValues,
} from '../lib/member-profile';
import { useAuthSession } from './AuthSessionProvider';

export interface MemberProfileViewProps {
  copy: MemberCopy;
  locale: Locale;
  theme: ThemeMode;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
}

type LoadStatus = 'loading' | 'loaded' | 'empty' | 'error';

export function MemberProfileView({
  copy,
  locale,
  theme,
  onToggleLocale,
  onToggleTheme,
}: MemberProfileViewProps) {
  const { session, apiBaseUrl, handleUnauthorized } = useAuthSession();

  const apiClient = useMemo(
    () =>
      new GymApiClient({
        baseUrl: apiBaseUrl,
        getLocale: () => locale,
        getAccessToken: () => session.accessToken,
      }),
    [apiBaseUrl, locale, session.accessToken],
  );

  const [loadStatus, setLoadStatus] = useState<LoadStatus>('loading');
  const [loadErrorMsg, setLoadErrorMsg] = useState<string | null>(null);
  const [profile, setProfile] = useState<SafeMemberProfileDto | null>(null);
  const [formValues, setFormValues] = useState<MemberProfileFormValues>({
    fullName: '',
    dob: '',
    gender: '',
    heightCm: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });
  const [saving, setSaving] = useState(false);
  const savingLockRef = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    if (!session.accessToken) return;
    setLoadStatus('loading');
    setLoadErrorMsg(null);
    try {
      const data = await apiClient.getMyProfile();
      setProfile(data);
      setFormValues(toMemberProfileFormValues(data));
      setLoadStatus('loaded');
    } catch (err: unknown) {
      const classified = classifyMemberProfileApiError(err);
      if (classified.kind === 'unauthorized') {
        handleUnauthorized();
        return;
      }
      if (classified.kind === 'empty') {
        setProfile(null);
        setLoadStatus('empty');
        return;
      }
      setLoadStatus('error');
      setLoadErrorMsg(
        classified.kind === 'network_error'
          ? copy.profileNetworkError
          : classified.message || copy.profileServerError,
      );
    }
  }, [
    apiClient,
    copy.profileNetworkError,
    copy.profileServerError,
    handleUnauthorized,
    session.accessToken,
  ]);

  useEffect(() => {
    let active = true;
    if (!session.accessToken) return;

    const run = async () => {
      if (!active) return;
      await loadProfile();
    };
    void run();

    return () => {
      active = false;
    };
  }, [loadProfile, session.accessToken]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || savingLockRef.current) return;

    setSaveError(null);
    setSaveSuccess(null);

    const validated = buildValidatedProfileUpdatePayload(profile, formValues);
    if (!validated.ok) {
      setSaveError(copy.profileValidationMessages[validated.errorKey]);
      return;
    }

    savingLockRef.current = true;
    setSaving(true);
    try {
      const updated = await apiClient.updateMyProfile(validated.payload);
      setProfile(updated);
      setFormValues(toMemberProfileFormValues(updated));
      setSaveSuccess(copy.profileSaveSuccess);
    } catch (err: unknown) {
      const classified = classifyMemberProfileApiError(err);
      if (classified.kind === 'unauthorized') {
        handleUnauthorized();
        return;
      }
      setSaveError(
        classified.kind === 'network_error'
          ? copy.profileNetworkError
          : classified.message || copy.profileServerError,
      );
    } finally {
      savingLockRef.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Live Member Profile (GET /api/v1/members/me & PATCH /api/v1/members/me) */}
      <SurfaceCard title={copy.personalInfoTitle}>
        {loadStatus === 'loading' ? (
          <div role="status" className="py-4 text-xs text-[var(--text-secondary)]">
            {copy.profileLoading}
          </div>
        ) : loadStatus === 'empty' ? (
          <div className="space-y-3 text-xs">
            <div className="flex items-start gap-2.5 rounded-xl bg-[var(--bg-surface-elevated)] p-3 text-[var(--text-secondary)]">
              <User className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
              <div className="space-y-1">
                <p className="font-bold text-[var(--text-primary)]">{copy.profileEmptyTitle}</p>
                <p>{copy.profileEmptyDesc}</p>
              </div>
            </div>
            <Link
              href="/register"
              className="inline-block rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 font-bold text-black"
            >
              {copy.completeRegistrationLink}
            </Link>
          </div>
        ) : loadStatus === 'error' ? (
          <div className="space-y-3 text-xs">
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{loadErrorMsg ?? copy.profileServerError}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadProfile()}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] px-3.5 py-2 font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{copy.profileRetryBtn}</span>
            </button>
          </div>
        ) : profile ? (
          <div className="space-y-4 text-xs">
            {profile.status === 'ONBOARDING' ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-200">
                {copy.profileOnboardingConsentNotice}
              </div>
            ) : null}

            {/* Server-Controlled Read-Only Identity & Status Summary */}
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
                <dt className="text-[var(--text-secondary)]">{copy.memberCodeLabel}</dt>
                <dd className="mt-0.5 font-mono font-bold text-[var(--brand-primary)]">
                  {profile.memberCode}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
                <dt className="text-[var(--text-secondary)]">{copy.accountStatusLabel}</dt>
                <dd className="mt-0.5 font-bold text-[var(--text-primary)]">{profile.status}</dd>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
                <dt className="text-[var(--text-secondary)]">{copy.membershipStatusLabel}</dt>
                <dd className="mt-0.5 font-bold text-[var(--text-secondary)]">
                  {copy.notYetAvailable}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
                <dt className="text-[var(--text-secondary)]">{copy.branchLabel}</dt>
                <dd className="mt-0.5 truncate font-mono text-[var(--text-secondary)]">
                  {profile.branchId ?? '—'}
                </dd>
              </div>
            </dl>

            {/* Editable Fields Only (Strict memberSelfProfileUpdateSchema Allowlist) */}
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3 pt-1">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {copy.profileEditTitle}
              </h3>

              {saveError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-rose-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>{saveError}</p>
                </div>
              ) : null}

              {saveSuccess ? (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-emerald-300"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>{saveSuccess}</p>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="profile-full-name"
                    className="mb-1 block text-[var(--text-secondary)]"
                  >
                    {copy.profileFullNameLabel}
                  </label>
                  <input
                    id="profile-full-name"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={150}
                    disabled={saving}
                    value={formValues.fullName}
                    onChange={(e) => {
                      setFormValues((prev) => ({ ...prev, fullName: e.target.value }));
                      setSaveSuccess(null);
                    }}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-[var(--text-primary)] disabled:opacity-50"
                  />
                </div>

                <div>
                  <label htmlFor="profile-dob" className="mb-1 block text-[var(--text-secondary)]">
                    {copy.profileDobLabel}
                  </label>
                  <input
                    id="profile-dob"
                    name="dob"
                    type="date"
                    autoComplete="bday"
                    disabled={saving}
                    value={formValues.dob}
                    onChange={(e) => {
                      setFormValues((prev) => ({ ...prev, dob: e.target.value }));
                      setSaveSuccess(null);
                    }}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-[var(--text-primary)] disabled:opacity-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-gender"
                    className="mb-1 block text-[var(--text-secondary)]"
                  >
                    {copy.profileGenderLabel}
                  </label>
                  <input
                    id="profile-gender"
                    name="gender"
                    type="text"
                    autoComplete="sex"
                    maxLength={24}
                    disabled={saving}
                    value={formValues.gender}
                    onChange={(e) => {
                      setFormValues((prev) => ({ ...prev, gender: e.target.value }));
                      setSaveSuccess(null);
                    }}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-[var(--text-primary)] disabled:opacity-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-height-cm"
                    className="mb-1 block text-[var(--text-secondary)]"
                  >
                    {copy.profileHeightCmLabel}
                  </label>
                  <input
                    id="profile-height-cm"
                    name="heightCm"
                    type="number"
                    min={50}
                    max={260}
                    step="0.1"
                    disabled={saving}
                    value={formValues.heightCm}
                    onChange={(e) => {
                      setFormValues((prev) => ({ ...prev, heightCm: e.target.value }));
                      setSaveSuccess(null);
                    }}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-[var(--text-primary)] disabled:opacity-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-emergency-name"
                    className="mb-1 block text-[var(--text-secondary)]"
                  >
                    {copy.profileEmergencyNameLabel}
                  </label>
                  <input
                    id="profile-emergency-name"
                    name="emergencyContactName"
                    type="text"
                    autoComplete="off"
                    maxLength={150}
                    disabled={saving}
                    value={formValues.emergencyContactName}
                    onChange={(e) => {
                      setFormValues((prev) => ({ ...prev, emergencyContactName: e.target.value }));
                      setSaveSuccess(null);
                    }}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-[var(--text-primary)] disabled:opacity-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-emergency-phone"
                    className="mb-1 block text-[var(--text-secondary)]"
                  >
                    {copy.profileEmergencyPhoneLabel}
                  </label>
                  <input
                    id="profile-emergency-phone"
                    name="emergencyContactPhone"
                    type="tel"
                    autoComplete="off"
                    placeholder="+919876543210"
                    disabled={saving}
                    value={formValues.emergencyContactPhone}
                    onChange={(e) => {
                      setFormValues((prev) => ({
                        ...prev,
                        emergencyContactPhone: e.target.value,
                      }));
                      setSaveSuccess(null);
                    }}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-[var(--text-primary)] disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 font-bold text-black disabled:opacity-50"
                >
                  {saving ? copy.profileSavingBtn : copy.profileSaveBtn}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setFormValues(toMemberProfileFormValues(profile));
                    setSaveError(null);
                    setSaveSuccess(null);
                  }}
                  className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-4 py-2 font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] disabled:opacity-50"
                >
                  {copy.profileResetBtn}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </SurfaceCard>

      {/* Membership Status & Expiry (Unavailable until backend API exists) */}
      <SurfaceCard title={copy.membershipTitle} subtitle={copy.notYetAvailable}>
        <div className="flex items-start gap-2.5 rounded-xl bg-[var(--bg-surface-elevated)] p-3 text-xs text-[var(--text-secondary)]">
          <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
          <p>{copy.membershipUnavailableDesc}</p>
        </div>
      </SurfaceCard>

      {/* QR Check-In / Check-Out (Unavailable) */}
      <SurfaceCard title={copy.qrCheckIn} subtitle={copy.notYetAvailable}>
        <div className="flex items-start gap-2.5 rounded-xl bg-[var(--bg-surface-elevated)] p-3 text-xs text-[var(--text-secondary)]">
          <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
          <p>{copy.qrUnavailableDesc}</p>
        </div>
      </SurfaceCard>

      {/* Payment & Receipt History (Unavailable until backend API exists) */}
      <SurfaceCard title={copy.paymentHistoryTitle} subtitle={copy.notYetAvailable}>
        <div className="flex items-start gap-2.5 rounded-xl bg-[var(--bg-surface-elevated)] p-3 text-xs text-[var(--text-secondary)]">
          <Receipt className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
          <p>{copy.receiptsUnavailableDesc}</p>
        </div>
      </SurfaceCard>

      {/* Settings & Theme Controls */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-2">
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
