'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Dumbbell } from 'lucide-react';
import { getDictionary } from '@gym/localization';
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
  const { apiBaseUrl, locale, establishSession } = useAuthSession();
  const t = getDictionary(locale).unifiedPwa;

  const [mode, setMode] = useState<'member' | 'staff'>('staff');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Member Phone + OTP state
  const [gymId, setGymId] = useState('');
  const [phone, setPhone] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');

  // Password Login + Staff TOTP MFA state (defaults to tfci-gym)
  const [gymSlug, setGymSlug] = useState(process.env.NEXT_PUBLIC_DEFAULT_GYM_SLUG ?? 'tfci-gym');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmDeviceReplace, setConfirmDeviceReplace] = useState(false);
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

  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.sessionStorage.getItem('tfci_pending_mfa');
      if (raw) {
        window.sessionStorage.removeItem('tfci_pending_mfa');
      }
    } catch {
      return;
    }
    if (!raw) return;

    let parsed: { accessToken?: string; authLevel?: string } | null = null;
    try {
      parsed = JSON.parse(raw) as { accessToken?: string; authLevel?: string };
    } catch {
      return;
    }
    const token = parsed?.accessToken;
    const nextStep = resolveStaffLoginNextStep(parsed?.authLevel);
    if (!token || nextStep === 'FULL') return;

    setMode('staff');
    setError(null);

    if (nextStep === 'MFA_ENROLLMENT_REQUIRED') {
      setSubmitting(true);
      void requestMfaEnrollment(apiBaseUrl, token)
        .then((enrollRes) => {
          if (!enrollRes.ok || !enrollRes.data) {
            setError(enrollRes.message ?? 'Unable to initialize MFA enrollment.');
            return;
          }
          setMfaPendingToken(token);
          setMfaStep('MFA_ENROLLMENT_REQUIRED');
          setEnrollmentData(enrollRes.data);
          setTotpCode('');
        })
        .catch(() => {
          setError('Network error initializing MFA enrollment');
        })
        .finally(() => {
          setSubmitting(false);
        });
      return;
    }

    setMfaPendingToken(token);
    setMfaStep('MFA_PENDING');
    setEnrollmentData(null);
    setTotpCode('');
    setUseRecoveryMode(false);
    setRecoveryCode('');
  }, [apiBaseUrl]);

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

  async function submitStaffLogin(forceLogoutPrevious: boolean) {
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
          ...(forceLogoutPrevious ? { forceLogoutPrevious: true } : {}),
        }),
      });
      const json = (await res.json()) as {
        data?: { accessToken?: string; authLevel?: string };
        errorCode?: string;
        message?: string;
      };
      if (res.status === 409 && json.errorCode === 'ACTIVE_SESSION_EXISTS') {
        setConfirmDeviceReplace(true);
        return;
      }
      setConfirmDeviceReplace(false);
      setPassword('');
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
      setConfirmDeviceReplace(false);
      setPassword('');
      setError('Network error during login');
    } finally {
      setSubmitting(false);
    }
  }

  function handleStaffLogin(e: React.FormEvent) {
    e.preventDefault();
    void submitStaffLogin(false);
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
    <div className="relative min-h-screen w-full overflow-x-hidden bg-black text-[var(--text-primary)]">
      {/* Full-screen pull-up background photo (crystal clear) */}
      <img
        src="/images/login-pullup-bg.jpg"
        alt="TFC I Gym pull-up training"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-100"
      />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-black/25 via-black/15 to-black/60" />

      {/* Strictly Phone-First Compact Centered App Container */}
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[340px] flex-col justify-center px-3 py-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/55 px-3 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </Link>
          </div>

          <div className="rounded-2xl border border-white/20 bg-black/55 p-4 shadow-2xl backdrop-blur-md">
            <div className="mb-3">
              <h1 className="text-base font-extrabold text-white">{t.loginTitle}</h1>
              <p className="text-[11px] text-neutral-300">{t.loginSubtitle}</p>
            </div>
          <div className="space-y-4">
            {error ? (
              <div
                role="alert"
                className="rounded border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300"
              >
                {error}
              </div>
            ) : null}

            {confirmDeviceReplace ? (
              <div
                role="alertdialog"
                aria-label="Active session on another device"
                className="space-y-2.5 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-xs"
              >
                <p className="font-extrabold text-amber-300">
                  Already Logged In on Another Device
                </p>
                <p className="leading-relaxed text-amber-100/90">
                  This account is already active on another device. If you continue here, the
                  previous device will be automatically logged out.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setConfirmDeviceReplace(false);
                      setPassword('');
                    }}
                    className="rounded-lg border border-white/20 bg-black/40 py-2 font-bold text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitStaffLogin(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--brand-primary)] py-2 font-extrabold text-black disabled:opacity-75"
                  >
                    {submitting ? (
                      <Dumbbell className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'OK, Continue'
                    )}
                  </button>
                </div>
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
                  className="inline-flex w-full items-center justify-center gap-2 rounded bg-[var(--brand-primary)] py-2 font-bold text-black disabled:opacity-75"
                >
                  {submitting ? (
                    <>
                      <Dumbbell className="h-4 w-4 animate-spin" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    t.staffLoginBtn
                  )}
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
          </div>
        </div>
      </div>
    </div>
  );
}
