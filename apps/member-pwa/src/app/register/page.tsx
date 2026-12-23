'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getDictionary } from '@gym/localization';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from '../../components/AuthSessionProvider';
import { isAdultDobKolkata } from '../../lib/unified-auth';

export default function MemberRegisterPage() {
  const { session, apiBaseUrl, locale, establishSession } = useAuthSession();
  const t = getDictionary(locale).unifiedPwa;

  // Member-only OTP verification + M2-C1 18+ onboarding (no public role selector)
  const [gymId, setGymId] = useState('');
  const [phone, setPhone] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
      const json = (await res.json()) as { data?: { challengeId?: string }; message?: string };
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
      await establishSession(json.data.accessToken);
    } catch {
      setError('Network error verifying OTP');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOnboardingSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    if (!isAdultDobKolkata(dob)) {
      setError('Member registration is restricted to adults aged 18 and above.');
      return;
    }
    if (!session.accessToken) {
      setError('Please verify your phone OTP first.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/members/onboarding`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        credentials: 'include',
        body: JSON.stringify({ fullName: fullName.trim(), dob }),
      });
      const json = (await res.json()) as {
        data?: { memberCode?: string; status?: string };
        message?: string;
      };
      if (!res.ok) {
        setError(json.message ?? `Onboarding failed (${res.status})`);
        return;
      }
      setStatusMsg(
        `Profile created (${json.data?.memberCode ?? ''}) in ${json.data?.status ?? 'ONBOARDING'} status. ${t.consentNotice}`,
      );
    } catch {
      setError('Network error submitting onboarding');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] px-4 py-6 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-white transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </Link>
          <span className="text-xs font-extrabold tracking-tight text-white">
            TFC <span className="text-[var(--brand-primary)]">I</span> GYM
          </span>
        </div>

        <SurfaceCard title={t.registerTitle} subtitle={t.registerSubtitle}>
          <div className="space-y-4 text-xs">
            <div className="rounded border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
              {t.consentNotice}
            </div>

            {error ? (
              <div
                role="alert"
                className="rounded border border-rose-500/40 bg-rose-500/10 p-2.5 text-rose-300"
              >
                {error}
              </div>
            ) : null}

            {statusMsg ? (
              <div className="rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-emerald-300">
                {statusMsg}
              </div>
            ) : null}

            {!session.accessToken ? (
              !challengeId ? (
                <form onSubmit={(e) => void handleRequestOtp(e)} className="space-y-3">
                  <div>
                    <label
                      htmlFor="register-gym-id"
                      className="mb-1 block text-[var(--text-secondary)]"
                    >
                      {t.gymIdLabel}
                    </label>
                    <input
                      id="register-gym-id"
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
                      htmlFor="register-phone"
                      className="mb-1 block text-[var(--text-secondary)]"
                    >
                      {t.phoneLabel}
                    </label>
                    <input
                      id="register-phone"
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
                <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-3">
                  <div>
                    <label
                      htmlFor="register-otp"
                      className="mb-1 block text-[var(--text-secondary)]"
                    >
                      {t.otpCodeLabel}
                    </label>
                    <input
                      id="register-otp"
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
            ) : (
              <form onSubmit={(e) => void handleOnboardingSubmit(e)} className="space-y-3">
                <div>
                  <label
                    htmlFor="register-full-name"
                    className="mb-1 block text-[var(--text-secondary)]"
                  >
                    {t.fullNameLabel}
                  </label>
                  <input
                    id="register-full-name"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="register-dob" className="mb-1 block text-[var(--text-secondary)]">
                    {t.dobLabel}
                  </label>
                  <input
                    id="register-dob"
                    name="dob"
                    type="date"
                    autoComplete="bday"
                    required
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded bg-[var(--brand-primary)] py-2 font-bold text-black disabled:opacity-50"
                >
                  {t.registerSubmitBtn}
                </button>
              </form>
            )}

            <p className="text-center text-[var(--text-secondary)]">
              <Link href="/login" className="text-[var(--brand-primary)] underline">
                {t.loginBtn}
              </Link>
            </p>
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
}
