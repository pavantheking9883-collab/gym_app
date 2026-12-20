'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { GymApiClient } from '@gym/api-client';
import { getDictionary } from '@gym/localization';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from '../../components/AuthSessionProvider';

function ActivateAccountForm() {
  const searchParams = useSearchParams();
  const { apiBaseUrl, locale } = useAuthSession();
  const t = getDictionary(locale).registrations;

  const token = searchParams.get('token') ?? '';
  const gymSlug = searchParams.get('gym') ?? '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activatedLoginId, setActivatedLoginId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token || !gymSlug) {
      setError('Invalid or missing activation link parameters.');
      return;
    }
    if (password.length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const apiClient = new GymApiClient({ baseUrl: apiBaseUrl, getLocale: () => locale });
      const res = await apiClient.activateAccount(gymSlug, { token, password });
      setActivatedLoginId(res.loginId);
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (activatedLoginId) {
    return (
      <SurfaceCard title={t.activationSuccessTitle} subtitle={t.activationSuccessBody}>
        <div className="space-y-3 text-xs">
          <p>
            <strong>{t.loginIdLabel}:</strong> {activatedLoginId}
          </p>
          <Link
            href="/login"
            className="inline-block rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 font-bold text-black"
          >
            Sign In
          </Link>
        </div>
      </SurfaceCard>
    );
  }

  return (
    <SurfaceCard title={t.activateTitle} subtitle={t.activateSubtitle}>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
        {error ? (
          <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-rose-300">
            {error}
          </p>
        ) : null}

        <label className="block space-y-1">
          <span className="font-semibold text-[var(--text-secondary)]">{t.newPasswordLabel}</span>
          <input
            type="password"
            required
            minLength={10}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2"
          />
        </label>

        <label className="block space-y-1">
          <span className="font-semibold text-[var(--text-secondary)]">
            {t.confirmPasswordLabel}
          </span>
          <input
            type="password"
            required
            minLength={10}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2"
          />
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 font-bold text-black disabled:opacity-50"
        >
          {t.activateBtn}
        </button>
      </form>
    </SurfaceCard>
  );
}

export default function ActivateAccountPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center p-4">
      <div className="w-full">
        <Suspense fallback={null}>
          <ActivateAccountForm />
        </Suspense>
      </div>
    </main>
  );
}
