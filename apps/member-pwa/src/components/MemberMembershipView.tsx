'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Calendar, CreditCard, IdCard, Snowflake } from 'lucide-react';
import { ApiClientError, GymApiClient } from '@gym/api-client';
import type {
  FreezeRequestDto,
  MembershipPlanDto,
  MembershipSubscriptionDto,
} from '@gym/types';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from './AuthSessionProvider';

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function MemberMembershipView() {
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

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [plans, setPlans] = useState<MembershipPlanDto[]>([]);
  const [current, setCurrent] = useState<MembershipSubscriptionDto | null>(null);
  const [upcoming, setUpcoming] = useState<MembershipSubscriptionDto[]>([]);
  const [history, setHistory] = useState<MembershipSubscriptionDto[]>([]);
  const [freezes, setFreezes] = useState<FreezeRequestDto[]>([]);
  const [memberCode, setMemberCode] = useState<string>('');
  const [memberName, setMemberName] = useState<string>('');

  const [freezeStart, setFreezeStart] = useState('');
  const [freezeEnd, setFreezeEnd] = useState('');
  const [freezeReason, setFreezeReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!session.accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [mine, availablePlans] = await Promise.all([
        api.getMyMemberships(),
        api.listMembershipPlans(false),
      ]);
      setCurrent(mine.current);
      setUpcoming(mine.upcoming);
      setHistory(mine.history);
      setFreezes(mine.freezeRequests);
      setMemberCode(mine.memberCode);
      setMemberName(mine.memberName);
      setPlans(availablePlans);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        handleUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to load membership details');
    } finally {
      setLoading(false);
    }
  }, [api, session.accessToken, handleUnauthorized]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleRequestOrder(planId: string) {
    setSubmitting(true);
    setFeedback(null);
    setError(null);
    try {
      const idempotencyKey = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const orderType = current ? 'RENEWAL' : 'NEW_PURCHASE';
      await api.createMembershipOrder({ planId, orderType, idempotencyKey });
      setFeedback('Payment order created. Complete manual UPI payment in the Payments page.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create renewal order');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFreezeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!current) return;
    if (freezeStart && freezeEnd && freezeEnd < freezeStart) {
      setError('Freeze end date cannot be earlier than start date.');
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    setError(null);
    try {
      await api.requestMembershipFreeze({
        subscriptionId: current.id,
        startDate: freezeStart,
        endDate: freezeEnd,
        reason: freezeReason,
      });
      setFreezeStart('');
      setFreezeEnd('');
      setFreezeReason('');
      setFeedback('Freeze request submitted for admin approval.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit freeze request');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <SurfaceCard title="Membership">
        <p className="text-xs text-[var(--text-secondary)]">Loading membership details...</p>
      </SurfaceCard>
    );
  }

  return (
    <div className="space-y-5">
      {error ? (
        <div className="rounded-[var(--radius-md)] border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div className="rounded-[var(--radius-md)] border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
          {feedback}{' '}
          <Link href="/app/member/payments" className="underline">
            Go to Payments
          </Link>
        </div>
      ) : null}

      {/* Digital Membership Card */}
      <SurfaceCard title="Digital Membership Card" subtitle="TFC I — Verified server-side status">
        <div className="rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--bg-surface-elevated)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
                <IdCard className="h-6 w-6" />
              </span>
              <div>
                <p className="text-base font-extrabold">{memberName || 'Member'}</p>
                <p className="font-mono text-xs text-[var(--brand-primary)]">{memberCode}</p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                current
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {current ? current.status : 'NO ACTIVE MEMBERSHIP'}
            </span>
          </div>

          {current ? (
            <div className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[var(--text-secondary)]">Plan</p>
                <p className="font-semibold">
                  {locale === 'te' ? current.planNameTe : current.planNameEn}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Valid From</p>
                <p className="font-semibold">{current.startsAt.slice(0, 10)}</p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Expires On</p>
                <p className="font-semibold text-[var(--brand-primary)]">
                  {current.endsAtExclusive.slice(0, 10)}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-[var(--text-secondary)]">
              Select a plan below to create a payment order. Membership activates only after verified payment.
            </p>
          )}
        </div>
      </SurfaceCard>

      {/* Queued Early Renewals */}
      {upcoming.length > 0 ? (
        <SurfaceCard title="Queued Renewals (Upcoming)" subtitle="Starts automatically after current plan expires">
          <div className="space-y-2 text-xs">
            {upcoming.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3"
              >
                <span className="font-semibold">{sub.planNameEn}</span>
                <span className="text-[var(--text-secondary)]">
                  {sub.startsAt.slice(0, 10)} → {sub.endsAtExclusive.slice(0, 10)}
                </span>
                <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-bold text-sky-300">
                  {sub.status}
                </span>
              </div>
            ))}
          </div>
        </SurfaceCard>
      ) : null}

      {/* Available Plans */}
      <SurfaceCard title="Available Plans" subtitle="Non-GST ordinary receipt pricing">
        {plans.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No membership plans published yet.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {plans.map((plan) => {
              const effectivePrice = plan.promoPricePaise ?? plan.pricePaise;
              return (
                <div
                  key={plan.id}
                  className="flex flex-col justify-between rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-4"
                >
                  <div className="space-y-1.5">
                    <p className="text-sm font-bold">
                      {locale === 'te' ? plan.nameTe : plan.nameEn}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {plan.durationValue}{' '}
                      {plan.durationType === 'CALENDAR_MONTHS' ? 'month(s)' : 'day(s)'}
                    </p>
                    {plan.descriptionEn ? (
                      <p className="text-xs text-[var(--text-secondary)]">{plan.descriptionEn}</p>
                    ) : null}
                    <p className="pt-1 text-lg font-extrabold text-[var(--brand-primary)]">
                      {formatInr(effectivePrice)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleRequestOrder(plan.id)}
                    className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3 py-2 text-xs font-bold text-black disabled:opacity-50"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    <span>{current ? 'Request Early Renewal' : 'Choose Plan'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </SurfaceCard>

      {/* Freeze Request */}
      {current ? (
        <SurfaceCard title="Request Membership Freeze" subtitle="Subject to admin/owner approval">
          <form onSubmit={(e) => void handleFreezeSubmit(e)} className="grid gap-3 md:grid-cols-4">
            <input
              type="date"
              required
              value={freezeStart}
              onChange={(e) => setFreezeStart(e.target.value)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            />
            <input
              type="date"
              required
              value={freezeEnd}
              onChange={(e) => setFreezeEnd(e.target.value)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              minLength={5}
              placeholder="Reason for freeze"
              value={freezeReason}
              onChange={(e) => setFreezeReason(e.target.value)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--brand-primary)] px-3 py-2 text-xs font-bold text-[var(--brand-primary)] disabled:opacity-50"
            >
              <Snowflake className="h-3.5 w-3.5" />
              <span>Submit Freeze</span>
            </button>
          </form>
          {freezes.length > 0 ? (
            <div className="mt-4 space-y-2 text-xs">
              {freezes.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-2.5"
                >
                  <span>
                    {f.startDate} → {f.endDate} ({f.freezeDays} days)
                  </span>
                  <span className="font-bold text-[var(--brand-primary)]">{f.status}</span>
                </div>
              ))}
            </div>
          ) : null}
        </SurfaceCard>
      ) : null}

      {/* History */}
      <SurfaceCard title="Membership History">
        {history.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No membership records yet.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {history.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3"
              >
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-[var(--brand-primary)]" />
                  <div>
                    <p className="font-semibold">{sub.planNameEn}</p>
                    <p className="text-[var(--text-secondary)]">
                      {sub.startsAt.slice(0, 10)} → {sub.endsAtExclusive.slice(0, 10)}
                    </p>
                  </div>
                </div>
                <span className="font-bold">{sub.status}</span>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
