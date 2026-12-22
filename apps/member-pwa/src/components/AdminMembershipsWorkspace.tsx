'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { GymApiClient } from '@gym/api-client';
import type {
  FreezeRequestDto,
  MembershipPlanDto,
  MembershipSubscriptionDto,
  MembershipSubscriptionStatus,
  PlanDurationType,
} from '@gym/types';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from './AuthSessionProvider';

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function AdminMembershipsWorkspace() {
  const { session, apiBaseUrl, locale } = useAuthSession();
  const api = useMemo(
    () =>
      new GymApiClient({
        baseUrl: apiBaseUrl,
        getLocale: () => locale,
        getAccessToken: () => session.accessToken,
      }),
    [apiBaseUrl, locale, session.accessToken],
  );

  const [plans, setPlans] = useState<MembershipPlanDto[]>([]);
  const [subscriptions, setSubscriptions] = useState<MembershipSubscriptionDto[]>([]);
  const [freezes, setFreezes] = useState<FreezeRequestDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create plan form
  const [nameEn, setNameEn] = useState('');
  const [durationType, setDurationType] = useState<PlanDurationType>('CALENDAR_MONTHS');
  const [durationValue, setDurationValue] = useState('1');
  const [priceRupees, setPriceRupees] = useState('1500');

  const canWrite = session.permissions.includes('membership:write');
  const canApproveFreeze = session.permissions.includes('membership:freeze_approve');

  const loadData = useCallback(async () => {
    if (!session.accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [planRows, subRows, freezeRows] = await Promise.all([
        api.listMembershipPlans(true),
        api.listMembershipSubscriptions({
          ...(statusFilter ? { status: statusFilter as MembershipSubscriptionStatus } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
        }),
        canApproveFreeze ? api.listFreezeRequests('PENDING') : Promise.resolve([]),
      ]);
      setPlans(planRows);
      setSubscriptions(subRows);
      setFreezes(freezeRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load membership data');
    } finally {
      setLoading(false);
    }
  }, [api, session.accessToken, statusFilter, search, canApproveFreeze]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await api.createMembershipPlan({
        nameEn: nameEn.trim(),
        durationType,
        durationValue: Number(durationValue),
        pricePaise: Math.round(Number(priceRupees) * 100),
        isActive: true,
      });
      setNameEn('');
      setFeedback('Membership plan created.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create plan');
    }
  }

  async function handleDecideFreeze(requestId: string, decision: 'APPROVED' | 'REJECTED') {
    const reason =
      decision === 'APPROVED'
        ? 'Approved by gym management'
        : 'Rejected per gym freeze policy';
    try {
      await api.decideFreezeRequest(requestId, { decision, decisionReason: reason });
      setFeedback(`Freeze request ${decision.toLowerCase()}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update freeze request');
    }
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
          {feedback}
        </div>
      ) : null}

      {canWrite ? (
        <SurfaceCard title="Create Membership Plan" subtitle="Supports calendar-month and fixed-day durations">
          <form onSubmit={(e) => void handleCreatePlan(e)} className="grid gap-3 md:grid-cols-5">
            <input
              type="text"
              required
              minLength={2}
              placeholder="Plan Name (e.g. Quarterly Strength)"
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs md:col-span-2"
            />
            <select
              value={durationType}
              onChange={(e) => setDurationType(e.target.value as PlanDurationType)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            >
              <option value="CALENDAR_MONTHS">Calendar Months</option>
              <option value="FIXED_DAYS">Fixed Days</option>
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                required
                value={durationValue}
                onChange={(e) => setDurationValue(e.target.value)}
                placeholder="Qty"
                className="w-20 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-2 text-xs"
              />
              <input
                type="number"
                min={1}
                required
                value={priceRupees}
                onChange={(e) => setPriceRupees(e.target.value)}
                placeholder="₹"
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3 py-2 text-xs font-bold text-black"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Plan</span>
            </button>
          </form>
        </SurfaceCard>
      ) : null}

      <SurfaceCard title="Membership Plans">
        {plans.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No plans created yet.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            {plans.map((p) => (
              <div
                key={p.id}
                className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3 text-xs"
              >
                <p className="font-bold">{p.nameEn}</p>
                <p className="text-[var(--text-secondary)]">
                  {p.durationValue} {p.durationType === 'CALENDAR_MONTHS' ? 'month(s)' : 'day(s)'}
                </p>
                <p className="mt-1 text-base font-extrabold text-[var(--brand-primary)]">
                  {formatInr(p.promoPricePaise ?? p.pricePaise)}
                </p>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>

      {canApproveFreeze ? (
        <SurfaceCard title="Pending Freeze Requests">
          {freezes.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">No pending freeze requests.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {freezes.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3"
                >
                  <div>
                    <p className="font-bold">
                      {f.memberName} ({f.memberCode})
                    </p>
                    <p className="text-[var(--text-secondary)]">
                      {f.startDate} → {f.endDate} ({f.freezeDays} days) · {f.reason}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDecideFreeze(f.id, 'APPROVED')}
                      className="inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-emerald-500/20 px-3 py-1.5 font-bold text-emerald-300"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDecideFreeze(f.id, 'REJECTED')}
                      className="inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-rose-500/20 px-3 py-1.5 font-bold text-rose-300"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      ) : null}

      <SurfaceCard title="Subscriptions Directory">
        <div className="mb-3 flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="Search member name or code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="UPCOMING">UPCOMING</option>
            <option value="EXPIRING">EXPIRING</option>
            <option value="EXPIRED">EXPIRED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        </div>

        {loading ? (
          <p className="text-xs text-[var(--text-secondary)]">Loading subscriptions...</p>
        ) : subscriptions.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No subscriptions found.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {subscriptions.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3"
              >
                <div>
                  <p className="font-bold">
                    {sub.memberName} <span className="font-mono text-[var(--brand-primary)]">{sub.memberCode}</span>
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    {sub.planNameEn} · {sub.startsAt.slice(0, 10)} → {sub.endsAtExclusive.slice(0, 10)}
                  </p>
                </div>
                <span className="rounded-full bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 font-bold">
                  {sub.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
