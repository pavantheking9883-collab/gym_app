'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Mail, RefreshCw, Search, XCircle } from 'lucide-react';
import { GymApiClient } from '@gym/api-client';
import { getDictionary } from '@gym/localization';
import type {
  Locale,
  MembershipPlanDto,
  PermissionKey,
  RegistrationRequestDto,
  RegistrationRequestStatus,
} from '@gym/types';
import { SurfaceCard } from '@gym/ui';

export interface AdminRegistrationsWorkspaceProps {
  locale: Locale;
  accessToken: string | null;
  permissions: readonly PermissionKey[];
  apiBaseUrl?: string;
}

export function AdminRegistrationsWorkspace({
  locale,
  accessToken,
  permissions,
  apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000',
}: AdminRegistrationsWorkspaceProps) {
  const t = getDictionary(locale).registrations;

  const apiClient = useMemo(
    () =>
      new GymApiClient({
        baseUrl: apiBaseUrl,
        getLocale: () => locale,
        getAccessToken: () => accessToken,
      }),
    [accessToken, apiBaseUrl, locale],
  );

  const canWrite = permissions.includes('member:write');

  const [items, setItems] = useState<RegistrationRequestDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RegistrationRequestStatus | ''>('');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [plans, setPlans] = useState<MembershipPlanDto[]>([]);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'MANUAL_UPI' | 'CASH' | 'OTHER_APPROVED_OFFLINE_METHODS'
  >('MANUAL_UPI');
  const [paymentReference, setPaymentReference] = useState('');

  const loadList = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.listRegistrations({
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        page: 1,
        pageSize: 25,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load registration requests');
    } finally {
      setLoading(false);
    }
  }, [accessToken, apiClient, search, statusFilter]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!accessToken) return;
    void apiClient
      .listMembershipPlans(false)
      .then((list) => {
        setPlans(list);
        if (list[0]) {
          setSelectedPlanId((prev) => prev || list[0]!.id);
          setAmountRupees((prev) =>
            prev || String(Math.round((list[0]!.promoPricePaise ?? list[0]!.pricePaise) / 100)),
          );
        }
      })
      .catch(() => {});
  }, [accessToken, apiClient]);

  const handleOpenApprove = (req: RegistrationRequestDto) => {
    setRejectingId(null);
    setApprovingId(req.id);
    if (plans[0] && !selectedPlanId) {
      setSelectedPlanId(plans[0].id);
      setAmountRupees(String(Math.round((plans[0].promoPricePaise ?? plans[0].pricePaise) / 100)));
    }
    setPaymentReference('');
  };

  const handleApprove = async (req: RegistrationRequestDto) => {
    if (busyId) return;
    setBusyId(req.id);
    setError(null);
    setFeedback(null);
    try {
      const parsedAmount = amountRupees.trim() ? Number(amountRupees.trim()) : undefined;
      const res = await apiClient.approveRegistration(req.id, 'MEMBER', {
        ...(selectedPlanId ? { planId: selectedPlanId } : {}),
        ...(parsedAmount !== undefined && Number.isFinite(parsedAmount) && parsedAmount >= 0
          ? { amountRupees: parsedAmount }
          : {}),
        paymentMethod,
        ...(paymentReference.trim().length >= 2
          ? { paymentReference: paymentReference.trim() }
          : {}),
      });
      setApprovingId(null);
      setPaymentReference('');
      const receiptNote = res.receipt
        ? ` Receipt: ${res.receipt.receiptNumber} (₹${Math.round(res.receipt.amountReceivedPaise / 100)}).`
        : '';
      const credSummary = `Approved & Active!${receiptNote} Login with Mobile (${req.phone}) or Email (${req.email}) or ID (${res.invitation.loginId}). Default Password: 123456789@.`;
      if (res.invitation.deliveryStatus === 'SENT') {
        setFeedback(`${credSummary} Email & Payment Receipt sent successfully.`);
      } else {
        setError(
          `${credSummary} Email ${res.invitation.deliveryStatus}${res.invitation.lastDeliveryError ? `: ${res.invitation.lastDeliveryError}` : ''}. Use the WhatsApp button below to share credentials instantly.`,
        );
      }
      await loadList();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Approval failed';
      setError(message);
      await loadList();
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: string) => {
    if (busyId) return;
    if (rejectReason.trim().length < 3) {
      setError('Please enter a rejection reason (at least 3 characters).');
      return;
    }
    setBusyId(id);
    setError(null);
    setFeedback(null);
    try {
      await apiClient.rejectRegistration(id, rejectReason.trim());
      setRejectingId(null);
      setRejectReason('');
      setFeedback('Registration rejected.');
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed');
      await loadList();
    } finally {
      setBusyId(null);
    }
  };

  const handleResend = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiClient.resendActivationEmail(id);
      if (res.invitation.deliveryStatus === 'SENT') {
        setFeedback(`Activation email resent successfully to ${res.invitation.email}.`);
      } else {
        setError(
          `Activation email ${res.invitation.deliveryStatus}${res.invitation.lastDeliveryError ? `: ${res.invitation.lastDeliveryError}` : ''}.`,
        );
      }
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resend failed');
      await loadList();
    } finally {
      setBusyId(null);
    }
  };

  if (!accessToken) {
    return (
      <SurfaceCard title={t.adminTitle} subtitle={t.adminSubtitle}>
        <p className="text-xs text-[var(--text-secondary)]">
          Sign in with an authorized management account above to review pending registrations.
        </p>
      </SurfaceCard>
    );
  }

  return (
    <div className="space-y-4">
      <SurfaceCard title={`${t.adminTitle} (${total})`} subtitle={t.adminSubtitle}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--text-secondary)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] py-2 pr-3 pl-9 text-xs"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as RegistrationRequestStatus | '')}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            >
              <option value="">{t.allStatuses}</option>
              <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
              <option value="ACTIVATION_PENDING">ACTIVATION_PENDING</option>
              <option value="EXPIRED_INVITATION">EXPIRED_INVITATION</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="REJECTED">REJECTED</option>
              <option value="SUSPENDED">SUSPENDED</option>
            </select>

            <button
              type="button"
              onClick={() => void loadList()}
              className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-2 text-xs font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          {error ? (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300">
              {error}
            </p>
          ) : null}
          {feedback ? (
            <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-xs text-emerald-300">
              {feedback}
            </p>
          ) : null}

          {loading ? (
            <p className="text-xs text-[var(--text-secondary)]">{t.loadingList}</p>
          ) : items.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">{t.emptyList}</p>
          ) : (
            <div className="space-y-2.5">
              {items.map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="font-bold text-[var(--text-primary)]">{req.fullName}</p>
                      <p className="text-[var(--text-secondary)]">
                        {req.email} · {req.phone} · Role: {req.requestedRole}
                      </p>
                      {req.notes ? (
                        <div className="mt-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">
                          {req.notes}
                        </div>
                      ) : null}
                      {req.assignedLoginId ? (
                        <p className="text-[11px] text-[var(--brand-primary)]">
                          {t.loginIdLabel}: {req.assignedLoginId}
                        </p>
                      ) : null}
                      {req.latestInvitation ? (
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          {t.deliveryLabel}: {req.latestInvitation.deliveryStatus} (attempts:{' '}
                          {req.latestInvitation.deliveryAttempts})
                          {req.latestInvitation.lastDeliveryError
                            ? ` — ${req.latestInvitation.lastDeliveryError}`
                            : ''}
                        </p>
                      ) : null}
                      {req.rejectionReason ? (
                        <p className="text-[11px] text-rose-300">Reason: {req.rejectionReason}</p>
                      ) : null}
                    </div>

                    <span className="rounded-full border border-[var(--border-default)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand-primary)]">
                      {req.status}
                    </span>
                  </div>

                  {canWrite ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {req.status === 'PENDING_APPROVAL' || req.status === 'REGISTERED' ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleOpenApprove(req)}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3 py-1.5 font-bold text-black disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>{busyId === req.id ? 'Approving...' : 'Approve & Send Receipt'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => setRejectingId(req.id)}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-rose-500/40 px-3 py-1.5 font-semibold text-rose-300 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>{t.rejectBtn}</span>
                          </button>
                        </>
                      ) : null}

                      {req.status === 'ACTIVATION_PENDING' ||
                      req.status === 'EXPIRED_INVITATION' ? (
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handleResend(req.id)}
                          className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span>{busyId === req.id ? 'Sending...' : t.resendBtn}</span>
                        </button>
                      ) : null}

                      {req.status === 'ACTIVE' && req.assignedLoginId ? (
                        <a
                          href={`https://wa.me/${req.phone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(
                            `Hello Hero ${req.fullName}! Your TFC I GYM account is ACTIVE.\n\nLogin ID: ${req.phone} (or ${req.email} / ${req.assignedLoginId})\nInitial Password: 123456789@\nLogin here: https://tfci-gym-pwa.vercel.app/login\n\nPlease change your password in Profile after login.`,
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 font-semibold text-emerald-300"
                        >
                          <span>Share Login on WhatsApp</span>
                        </a>
                      ) : null}
                    </div>
                  ) : null}

                  {approvingId === req.id ? (
                    <div className="mt-3 space-y-2.5 rounded-lg border border-[var(--brand-primary)]/40 bg-[var(--bg-canvas)] p-3">
                      <p className="font-bold text-[var(--brand-primary)]">
                        Confirm Payment &amp; Issue Virtual Receipt
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            Membership Plan
                          </span>
                          <select
                            value={selectedPlanId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setSelectedPlanId(nextId);
                              const p = plans.find((x) => x.id === nextId);
                              if (p) {
                                setAmountRupees(
                                  String(Math.round((p.promoPricePaise ?? p.pricePaise) / 100)),
                                );
                              }
                            }}
                            className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                          >
                            {plans.length === 0 ? (
                              <option value="">No active plans (credentials only)</option>
                            ) : (
                              plans.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.nameEn} — ₹{Math.round((p.promoPricePaise ?? p.pricePaise) / 100)}
                                </option>
                              ))
                            )}
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            Amount Paid (₹)
                          </span>
                          <input
                            type="number"
                            min={0}
                            step="1"
                            value={amountRupees}
                            onChange={(e) => setAmountRupees(e.target.value)}
                            placeholder="e.g. 1500"
                            className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            Payment Method
                          </span>
                          <select
                            value={paymentMethod}
                            onChange={(e) =>
                              setPaymentMethod(
                                e.target.value as
                                  | 'MANUAL_UPI'
                                  | 'CASH'
                                  | 'OTHER_APPROVED_OFFLINE_METHODS',
                              )
                            }
                            className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                          >
                            <option value="MANUAL_UPI">UPI</option>
                            <option value="CASH">Cash</option>
                            <option value="OTHER_APPROVED_OFFLINE_METHODS">Other Offline</option>
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            Reference / UTR (optional)
                          </span>
                          <input
                            value={paymentReference}
                            onChange={(e) => setPaymentReference(e.target.value)}
                            placeholder="e.g. UPI Ref / Cash"
                            className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handleApprove(req)}
                          className="rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3 py-1.5 font-bold text-black disabled:opacity-60"
                        >
                          {busyId === req.id ? 'Approving...' : 'Confirm Approve & Email Receipt'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setApprovingId(null)}
                          className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-1.5"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {rejectingId === req.id ? (
                    <div className="mt-3 space-y-2 border-t border-[var(--border-default)] pt-2">
                      <label className="block space-y-1">
                        <span className="font-semibold text-[var(--text-secondary)]">
                          {t.reasonLabel}
                        </span>
                        <input
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5"
                        />
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleReject(req.id)}
                          className="rounded-[var(--radius-md)] bg-rose-600 px-3 py-1.5 font-bold text-white"
                        >
                          {t.confirmRejectBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingId(null);
                            setRejectReason('');
                          }}
                          className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-1.5"
                        >
                          {t.cancelBtn}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </SurfaceCard>
    </div>
  );
}
