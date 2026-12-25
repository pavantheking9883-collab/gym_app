'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Receipt, Send } from 'lucide-react';
import { ApiClientError, GymApiClient } from '@gym/api-client';
import type {
  GymUpiConfigDto,
  ManualUpiSubmissionDto,
  OrdinaryReceiptDto,
  PaymentOrderDto,
} from '@gym/types';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from './AuthSessionProvider';

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function MemberPaymentsView() {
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

  const [orders, setOrders] = useState<PaymentOrderDto[]>([]);
  const [submissions, setSubmissions] = useState<ManualUpiSubmissionDto[]>([]);
  const [receipts, setReceipts] = useState<OrdinaryReceiptDto[]>([]);
  const [upiConfig, setUpiConfig] = useState<GymUpiConfigDto | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [utrReference, setUtrReference] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadPayments = useCallback(async () => {
    if (!session.accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getMyPayments();
      setOrders(data.orders);
      setSubmissions(data.submissions);
      setReceipts(data.receipts);
      setUpiConfig(data.upiConfig);
      const firstOpen = data.orders.find((o) => o.status !== 'PAID' && o.status !== 'CANCELLED');
      if (firstOpen) {
        setSelectedOrderId((prev) => prev || firstOpen.id);
        setAmountRupees((prev) => prev || String(firstOpen.remainingDuePaise / 100));
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        handleUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to load payment records');
    } finally {
      setLoading(false);
    }
  }, [api, session.accessToken, handleUnauthorized]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  async function handleSubmitUpi(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrderId) return;
    const parsedAmount = Number(amountRupees);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Please enter a valid positive amount in INR.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const paise = Math.round(parsedAmount * 100);
      await api.submitManualUpi({
        orderId: selectedOrderId,
        submittedAmountPaise: paise,
        utrReference: utrReference.trim(),
        paidAt: new Date().toISOString(),
      });
      setUtrReference('');
      setFeedback('UPI reference submitted for manual verification. Membership activates only after admin/owner approval.');
      await loadPayments();
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        handleUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to submit UPI payment reference');
    } finally {
      setSubmitting(false);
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

      {/* Gym UPI Details */}
      <SurfaceCard title="Gym UPI Payment Details" subtitle="Pay manually and submit your UTR for verification (No GST charged)">
        {upiConfig ? (
          <div className="grid gap-3 text-xs sm:grid-cols-3">
            <div>
              <p className="text-[var(--text-secondary)]">Payee</p>
              <p className="font-bold">{upiConfig.businessDisplayName}</p>
            </div>
            <div>
              <p className="text-[var(--text-secondary)]">UPI ID (VPA)</p>
              <p className="font-mono font-bold text-[var(--brand-primary)]">{upiConfig.upiVpa}</p>
            </div>
            <div>
              <p className="text-[var(--text-secondary)]">WhatsApp Support</p>
              <p className="font-semibold">{upiConfig.whatsappNumber}</p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            Gym UPI payment details have not been configured yet. Contact the front desk.
          </p>
        )}
      </SurfaceCard>

      {/* Submit Manual UPI Reference */}
      <SurfaceCard title="Submit UPI Payment Proof" subtitle="Does not auto-activate membership — requires bank credit verification">
        {orders.filter((o) => o.status !== 'PAID' && o.status !== 'CANCELLED').length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No pending payment orders.</p>
        ) : (
          <form onSubmit={(e) => void handleSubmitUpi(e)} className="grid gap-3 md:grid-cols-4">
            <select
              required
              value={selectedOrderId}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            >
              {orders
                .filter((o) => o.status !== 'PAID' && o.status !== 'CANCELLED')
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.planNameEn} — Due {formatInr(o.remainingDuePaise)}
                  </option>
                ))}
            </select>
            <input
              type="number"
              min={1}
              step="0.01"
              required
              placeholder="Amount Paid (₹)"
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              minLength={6}
              placeholder="UTR / Reference Number"
              value={utrReference}
              onChange={(e) => setUtrReference(e.target.value)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={submitting || !upiConfig}
              className="inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3 py-2 text-xs font-bold text-black disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Submit Proof</span>
            </button>
          </form>
        )}
      </SurfaceCard>

      {/* Submissions */}
      <SurfaceCard title="Submitted Payment Proofs">
        {loading ? (
          <p className="text-xs text-[var(--text-secondary)]">Loading...</p>
        ) : submissions.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No submissions yet.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {submissions.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3"
              >
                <div>
                  <p className="font-mono font-bold">{sub.utrReference}</p>
                  <p className="text-[var(--text-secondary)]">
                    Submitted: {formatInr(sub.submittedAmountPaise)}
                    {sub.rejectionReason ? ` · Reason: ${sub.rejectionReason}` : ''}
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

      {/* Ordinary Receipts (NO GST invoice) */}
      <SurfaceCard title="Payment Receipts" subtitle="Official membership payment receipts (GST unregistered — Tax: ₹0)">
        {receipts.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No receipts issued yet.</p>
        ) : (
          <div className="space-y-2.5 text-xs">
            {receipts.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3"
              >
                <div className="flex items-start gap-2.5">
                  <Receipt className="mt-0.5 h-4 w-4 text-[var(--brand-primary)]" />
                  <div className="space-y-0.5">
                    <p className="font-mono font-bold text-[var(--text-primary)]">
                      {r.receiptNumber}
                    </p>
                    <p className="text-[var(--text-secondary)]">
                      {r.paymentMethod === 'MANUAL_UPI'
                        ? 'UPI'
                        : r.paymentMethod === 'CASH'
                          ? 'Cash'
                          : r.paymentMethod}{' '}
                      · Ref: {r.paymentReference} · Tax: ₹0
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Issued:{' '}
                      {new Intl.DateTimeFormat('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }).format(new Date(r.issuedAt))}{' '}
                      IST
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-[var(--brand-primary)]">
                    {formatInr(r.amountReceivedPaise)}
                  </span>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded-md border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--brand-primary)]"
                  >
                    Print
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
