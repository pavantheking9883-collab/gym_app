'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getDictionary } from '@gym/localization';
import { FoundationControls, SurfaceCard } from '@gym/ui';
import { useAuthSession } from '../../components/AuthSessionProvider';
import {
  type MfaEnrollmentPayload,
  confirmMfaEnrollment,
  recoverPendingMfa,
  requestMfaEnrollment,
  resolveStaffLoginNextStep,
  verifyPendingMfa,
} from '../../lib/mfa-flow';
import { resolveWorkspaceRouteForRoles } from '../../lib/unified-auth';

export default function UnifiedLoginPage() {
  const router = useRouter();
  const { apiBaseUrl, locale, theme, toggleLocale, toggleTheme, establishSession } =
    useAuthSession();
  const t = getDictionary(locale).unifiedPwa;

  const [mode, setMode] = useState<'member' | 'staff'>('member');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Member Phone + OTP state
  const [gymId, setGymId] = useState('');
  const [phone, setPhone] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');

  // Staff Login + TOTP MFA state
  const [gymSlug, setGymSlug] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaPendingToken, setMfaPendingToken] = useState<string | null>(null);
  const [mfaStep, setMfaStep] = useState<'NONE' | 'MFA_ENROLLMENT_REQUIRED' | 'MFA_PENDING'>(
    'NONE',
  );
  const [enrollmentData, setEnrollmentData] = useState<MfaEnrollmentPayload | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [useRecoveryMode, setUseRecoveryMode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');

  function clearMfaState() {
    setMfaPendingToken(null);
    setMfaStep('NONE');
    setEnrollmentData(null);
    setTotpCode('');
    setUseRecoveryMode(false);
    setRecoveryCode('');
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/otp/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          gymId: gymId.trim(),
          phone: phone.trim(),
          purpose: 'MEMBER_LOGIN',
        }),
      });
      const json = (await res.json()) as {
        data?: { challengeId?: string };
        message?: string;
      };
      if (!res.ok || !json.data?.challengeId) {
        setError(json.message ?? `OTP request failed (${res.status})`);
        return;
      }
      setChallengeId(json.data.challengeId);
    } catch {
      setError('Network error requesting OTP');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!challengeId) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          gymId: gymId.trim(),
          phone: phone.trim(),
          challengeId,
          code: otpCode.trim(),
          purpose: 'MEMBER_LOGIN',
        }),
      });
      const json = (await res.json()) as { data?: { accessToken?: string }; message?: string };
      if (!res.ok || !json.data?.accessToken) {
        setError(json.message ?? `OTP verification failed (${res.status})`);
        return;
      }
      const next = await establishSession(json.data.accessToken);
      router.push(resolveWorkspaceRouteForRoles(next.roles) ?? '/app');
    } catch {
      setError('Network error verifying OTP');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStaffLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          gymSlug: gymSlug.trim(),
          identifier: identifier.trim(),
          password,
        }),
      });
      setPassword('');
      const json = (await res.json()) as {
        data?: { accessToken?: string; authLevel?: string };
        message?: string;
      };
      if (!res.ok || !json.data?.accessToken) {
        setError(json.message ?? `Login failed (${res.status})`);
        return;
      }
      const nextStep = resolveStaffLoginNextStep(json.data.authLevel);
      if (nextStep === 'FULL') {
        clearMfaState();
        const next = await establishSession(json.data.accessToken);
        router.push(resolveWorkspaceRouteForRoles(next.roles) ?? '/app');
        return;
      }

      if (nextStep === 'MFA_ENROLLMENT_REQUIRED') {
        const enrollRes = await requestMfaEnrollment(apiBaseUrl, json.data.accessToken);
        if (!enrollRes.ok || !enrollRes.data) {
          setError(enrollRes.message ?? 'Unable to initialize MFA enrollment.');
          return;
        }
        setMfaPendingToken(json.data.accessToken);
        setMfaStep('MFA_ENROLLMENT_REQUIRED');
        setEnrollmentData(enrollRes.data);
        setTotpCode('');
        return;
      }

      setMfaPendingToken(json.data.accessToken);
      setMfaStep('MFA_PENDING');
      setEnrollmentData(null);
      setTotpCode('');
      setUseRecoveryMode(false);
      setRecoveryCode('');
    } catch {
      setPassword('');
      setError('Network error during login');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetryEnrollment() {
    if (!mfaPendingToken) return;
    setError(null);
    setSubmitting(true);
    try {
      const enrollRes = await requestMfaEnrollment(apiBaseUrl, mfaPendingToken);
      if (!enrollRes.ok || !enrollRes.data) {
        if (enrollRes.status === 401 || enrollRes.errorCode === 'MFA_ENROLLMENT_DEADLINE_EXPIRED') {
          clearMfaState();
        }
        setError(enrollRes.message ?? 'Unable to regenerate MFA setup key.');
        return;
      }
      setEnrollmentData(enrollRes.data);
      setTotpCode('');
    } catch {
      setError('Network error initializing MFA enrollment');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmEnrollment(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaPendingToken) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await confirmMfaEnrollment(apiBaseUrl, mfaPendingToken, totpCode);
      if (!res.ok || !res.data?.accessToken) {
        if (res.status === 401 && res.errorCode === 'TOKEN_EXPIRED') {
          clearMfaState();
        }
        setError(res.message ?? `MFA confirmation failed (${res.status})`);
        return;
      }
      clearMfaState();
      const next = await establishSession(res.data.accessToken);
      router.push(resolveWorkspaceRouteForRoles(next.roles) ?? '/app');
    } catch {
      setError('Network error confirming MFA enrollment');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyTotp(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaPendingToken) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = useRecoveryMode
        ? await recoverPendingMfa(apiBaseUrl, mfaPendingToken, recoveryCode)
        : await verifyPendingMfa(apiBaseUrl, mfaPendingToken, totpCode);
      if (!res.ok || !res.data?.accessToken) {
        if (res.status === 401 && res.errorCode === 'TOKEN_EXPIRED') {
          clearMfaState();
        }
        setError(res.message ?? `MFA verification failed (${res.status})`);
        return;
      }
      clearMfaState();
      const next = await establishSession(res.data.accessToken);
      router.push(resolveWorkspaceRouteForRoles(next.roles) ?? '/app');
    } catch {
      setError('Network error verifying MFA');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:grid lg:grid-cols-12">
      {/* Distinct Split-Screen Editorial Visual Panel (separate art from Homepage) */}
      <div className="relative hidden overflow-hidden bg-black lg:col-span-6 lg:flex lg:flex-col lg:justify-between lg:p-10">
        <img
          src="/images/login-barbell-art.jpg"
          alt="TFC I Gym chalked hands on steel barbell"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-black/60" />

        <div className="relative z-10 flex items-center gap-3">
          <Link href="/" className="text-lg font-extrabold tracking-tight text-white">
            TFC <span className="text-[var(--brand-primary)]">I</span> GYM
          </Link>
        </div>

        <div className="relative z-10 max-w-md space-y-3">
          <span className="inline-block rounded-full border border-[var(--brand-primary)]/50 bg-[var(--brand-primary)]/15 px-3 py-1 text-[11px] font-bold text-[var(--brand-primary)]">
            DISCIPLINE · STRENGTH · RESULTS
          </span>
          <h2 className="text-3xl font-extrabold leading-tight text-white">
            Step Inside. <span className="text-[var(--brand-primary)]">Train With Purpose.</span>
          </h2>
          <p className="text-xs leading-relaxed text-neutral-300">
            Secure unified sign-in for TFC I Gym members, trainers, front-desk staff, and management
            — guided by Coach Shahir (15+ years experience).
          </p>
        </div>
      </div>

      {/* Right Auth Column */}
      <div className="flex min-h-screen flex-col justify-center px-4 py-6 lg:col-span-6 lg:px-10">
        <div className="mx-auto w-full max-w-md space-y-4">
          {/* Mobile-only distinct banner image */}
          <div className="relative h-36 overflow-hidden rounded-2xl border border-[var(--border-default)] lg:hidden">
            <img
              src="/images/login-barbell-art.jpg"
              alt="TFC I Gym barbell"
              className="h-full w-full object-cover opacity-65"
            />
            <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/90 via-black/30 to-transparent p-4">
              <p className="text-sm font-extrabold text-white">
                TFC <span className="text-[var(--brand-primary)]">I</span> — Secure Login
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <Link href="/" className="text-sm font-extrabold">
              TFC <span className="text-[var(--brand-primary)]">I</span>
            </Link>
            <FoundationControls
              locale={locale}
              theme={theme}
              onToggleLocale={toggleLocale}
              onToggleTheme={toggleTheme}
            />
          </div>

          <SurfaceCard title={t.loginTitle} subtitle={t.loginSubtitle}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('member');
                  clearMfaState();
                  setError(null);
                }}
                className={`rounded-[var(--radius-md)] px-3 py-2 text-xs font-bold ${
                  mode === 'member'
                    ? 'bg-[var(--brand-primary)] text-black'
                    : 'border border-[var(--border-default)] text-[var(--text-secondary)]'
                }`}
              >
                {t.memberTab}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('staff');
                  clearMfaState();
                  setError(null);
                }}
                className={`rounded-[var(--radius-md)] px-3 py-2 text-xs font-bold ${
                  mode === 'staff'
                    ? 'bg-[var(--brand-primary)] text-black'
                    : 'border border-[var(--border-default)] text-[var(--text-secondary)]'
                }`}
              >
                {t.staffTab}
              </button>
            </div>

            {error ? (
              <div
                role="alert"
                className="rounded border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300"
              >
                {error}
              </div>
            ) : null}

            {mode === 'member' ? (
              !challengeId ? (
                <form onSubmit={(e) => void handleRequestOtp(e)} className="space-y-3 text-xs">
                  <div>
                    <label
                      htmlFor="login-member-gym-id"
                      className="mb-1 block text-[var(--text-secondary)]"
                    >
                      {t.gymIdLabel}
                    </label>
                    <input
                      id="login-member-gym-id"
                      name="gymId"
                      type="text"
                      autoComplete="organization"
                      required
                      value={gymId}
                      onChange={(e) => setGymId(e.target.value)}
                      className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="login-member-phone"
                      className="mb-1 block text-[var(--text-secondary)]"
                    >
                      {t.phoneLabel}
                    </label>
                    <input
                      id="login-member-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded bg-[var(--brand-primary)] py-2 font-bold text-black disabled:opacity-50"
                  >
                    {t.requestOtpBtn}
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-3 text-xs">
                  <div>
                    <label
                      htmlFor="login-member-otp"
                      className="mb-1 block text-[var(--text-secondary)]"
                    >
                      {t.otpCodeLabel}
                    </label>
                    <input
                      id="login-member-otp"
                      name="otpCode"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded bg-[var(--brand-primary)] py-2 font-bold text-black disabled:opacity-50"
                  >
                    {t.verifyOtpBtn}
                  </button>
                </form>
              )
            ) : mfaStep === 'NONE' || !mfaPendingToken ? (
              <form onSubmit={(e) => void handleStaffLogin(e)} className="space-y-3 text-xs">
                <div>
                  <label
                    htmlFor="login-staff-gym-slug"
                    className="mb-1 block text-[var(--text-secondary)]"
                  >
                    {t.gymSlugLabel}
                  </label>
                  <input
                    id="login-staff-gym-slug"
                    name="gymSlug"
                    type="text"
                    autoComplete="organization"
                    required
                    value={gymSlug}
                    onChange={(e) => setGymSlug(e.target.value)}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-staff-identifier"
                    className="mb-1 block text-[var(--text-secondary)]"
                  >
                    {t.identifierLabel}
                  </label>
                  <input
                    id="login-staff-identifier"
                    name="identifier"
                    type="text"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-staff-password"
                    className="mb-1 block text-[var(--text-secondary)]"
                  >
                    {t.passwordLabel}
                  </label>
                  <input
                    id="login-staff-password"
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded bg-[var(--brand-primary)] py-2 font-bold text-black disabled:opacity-50"
                >
                  {t.staffLoginBtn}
                </button>
              </form>
            ) : mfaStep === 'MFA_ENROLLMENT_REQUIRED' && enrollmentData ? (
              <form onSubmit={(e) => void handleConfirmEnrollment(e)} className="space-y-3 text-xs">
                <div className="space-y-1 rounded border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/10 p-3">
                  <p className="font-bold text-[var(--brand-primary)]">{t.mfaEnrollTitle}</p>
                  <p className="text-[var(--text-secondary)]">{t.mfaEnrollSubtitle}</p>
                </div>

                <div className="space-y-1 rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
                  <p className="font-semibold text-[var(--text-secondary)]">{t.mfaSecretLabel}</p>
                  <code className="block break-all font-mono text-[var(--text-primary)]">
                    {enrollmentData.secretBase32}
                  </code>
                </div>

                <div className="space-y-1 rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
                  <p className="font-semibold text-[var(--text-secondary)]">
                    {t.mfaOtpAuthUriLabel}
                  </p>
                  <code className="block break-all font-mono text-[11px] text-[var(--text-secondary)]">
                    {enrollmentData.otpauthUri}
                  </code>
                </div>

                <div className="space-y-1.5 rounded border border-amber-500/40 bg-amber-500/10 p-3">
                  <p className="font-semibold text-amber-200">{t.mfaRecoveryCodesLabel}</p>
                  <ul className="grid grid-cols-2 gap-1 font-mono text-[11px] text-amber-100">
                    {enrollmentData.recoveryCodes.map((rc) => (
                      <li key={rc}>{rc}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <label
                    htmlFor="login-staff-totp"
                    className="mb-1 block text-[var(--text-secondary)]"
                  >
                    {t.totpCodeLabel}
                  </label>
                  <input
                    id="login-staff-totp"
                    name="totpCode"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 font-mono"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded bg-[var(--brand-primary)] py-2 font-bold text-black disabled:opacity-50"
                >
                  {t.mfaConfirmBtn}
                </button>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleRetryEnrollment()}
                    className="text-[11px] text-[var(--brand-primary)] underline disabled:opacity-50"
                  >
                    {t.mfaRetryEnrollBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearMfaState();
                      setError(null);
                    }}
                    className="text-[11px] text-[var(--text-secondary)] underline"
                  >
                    {t.mfaBackToLoginBtn}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={(e) => void handleVerifyTotp(e)} className="space-y-3 text-xs">
                {!useRecoveryMode ? (
                  <div>
                    <label
                      htmlFor="login-staff-totp"
                      className="mb-1 block text-[var(--text-secondary)]"
                    >
                      {t.totpCodeLabel}
                    </label>
                    <input
                      id="login-staff-totp"
                      name="totpCode"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 font-mono"
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="login-staff-recovery-code"
                      className="mb-1 block text-[var(--text-secondary)]"
                    >
                      {t.mfaRecoveryCodeLabel}
                    </label>
                    <input
                      id="login-staff-recovery-code"
                      name="recoveryCode"
                      type="text"
                      autoComplete="off"
                      required
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 font-mono"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded bg-[var(--brand-primary)] py-2 font-bold text-black disabled:opacity-50"
                >
                  {useRecoveryMode ? t.mfaRecoverBtn : t.verifyMfaBtn}
                </button>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setUseRecoveryMode((prev) => !prev);
                      setError(null);
                    }}
                    className="text-[11px] text-[var(--brand-primary)] underline"
                  >
                    {useRecoveryMode ? t.mfaUseTotpBtn : t.mfaUseRecoveryCodeBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearMfaState();
                      setError(null);
                    }}
                    className="text-[11px] text-[var(--text-secondary)] underline"
                  >
                    {t.mfaBackToLoginBtn}
                  </button>
                </div>
              </form>
            )}

            <p className="text-center text-xs text-[var(--text-secondary)]">
              <Link href="/register" className="text-[var(--brand-primary)] underline">
                {t.registerBtn}
              </Link>
            </p>
          </div>
        </SurfaceCard>
        </div>
      </div>
    </div>
  );
}
