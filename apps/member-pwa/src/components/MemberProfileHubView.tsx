'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  CreditCard,
  IdCard,
  Lock,
  QrCode,
  Target,
  TrendingUp,
  User,
} from 'lucide-react';
import { ApiClientError, GymApiClient } from '@gym/api-client';
import type { SafeMemberProfileDto } from '@gym/types';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from './AuthSessionProvider';

const GROWTH_HUB = [
  { label: 'Bench Press PR', value: '75 kg', progress: 75 },
  { label: 'Squat PR', value: '100 kg', progress: 68 },
  { label: 'Consistency Score', value: '88%', progress: 88 },
];

export function MemberProfileHubView() {
  const { session, apiBaseUrl, locale, handleUnauthorized } = useAuthSession();
  const api = useMemo(
    () =>
      new GymApiClient({
        baseUrl: apiBaseUrl,
        getLocale: () => locale,
        getAccessToken: () => session.accessToken,
      }),
    [apiBaseUrl, locale, session.accessToken],
  );

  const [profile, setProfile] = useState<SafeMemberProfileDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    if (newPassword.length < 8) {
      setPwErr('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwErr('New password and confirm password do not match.');
      return;
    }
    setPwSaving(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/password/change`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${session.accessToken ?? ''}`,
        },
        credentials: 'include',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setPwErr(json.message ?? `Failed to change password (${res.status}).`);
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMsg('Password updated successfully!');
    } catch {
      setPwErr('Unable to reach server. Please try again.');
    } finally {
      setPwSaving(false);
    }
  }

  useEffect(() => {
    if (!session.accessToken) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getMyProfile()
      .then((data) => {
        if (!active) return;
        setProfile(data);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.statusCode === 401) {
          handleUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load profile details');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, session.accessToken, handleUnauthorized]);

  return (
    <div className="mx-auto max-w-md space-y-4">
      {error ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      ) : null}

      {/* Member Identity (Loaded from authenticated backend API) */}
      <section className="flex items-center gap-3.5 rounded-3xl border border-[var(--brand-primary)]/40 bg-[var(--bg-surface)] p-5">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
          <User className="h-7 w-7" />
        </span>
        <div className="min-w-0">
          {loading ? (
            <p className="text-xs text-[var(--text-secondary)]">Loading member profile...</p>
          ) : profile ? (
            <>
              <p className="truncate text-lg font-extrabold">{profile.fullName}</p>
              <p className="font-mono text-xs font-bold text-[var(--brand-primary)]">
                {profile.memberCode}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Status: {profile.status}
              </p>
            </>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">Profile unavailable</p>
          )}
        </div>
      </section>

      {/* Member Target */}
      <SurfaceCard title="My Target" subtitle="Sample goal · Coach Shahir plan">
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
              <p className="text-[11px] text-[var(--text-secondary)]">
                Show QR pass &amp; monthly history
              </p>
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
              <p className="text-[11px] text-[var(--text-secondary)]">
                Active plan, card &amp; freeze requests
              </p>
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
              <p className="text-[11px] text-[var(--text-secondary)]">
                UPI proof &amp; ordinary receipts
              </p>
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

      {/* Change Password */}
      <SurfaceCard title="Change Password" subtitle="Update your account login password">
        <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-2.5 text-xs">
          {pwErr ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-rose-300">
              {pwErr}
            </div>
          ) : null}
          {pwMsg ? (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2 text-emerald-300">
              {pwMsg}
            </div>
          ) : null}
          <input
            type="password"
            required
            autoComplete="current-password"
            placeholder="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
          />
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            placeholder="New password (min 8 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
          />
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
          />
          <button
            type="submit"
            disabled={pwSaving}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-primary)] py-2 font-extrabold text-black disabled:opacity-60"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{pwSaving ? 'Updating...' : 'Update Password'}</span>
          </button>
        </form>
      </SurfaceCard>
    </div>
  );
}
