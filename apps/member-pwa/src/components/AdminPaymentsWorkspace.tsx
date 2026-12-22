'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Save, XCircle } from 'lucide-react';
import { GymApiClient } from '@gym/api-client';
import type { ManualUpiSubmissionDto, RevenueReportDto } from '@gym/types';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from './AuthSessionProvider';

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function AdminPaymentsWorkspace() {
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

  const canVerify = session.permissions.includes('payment:verify');
  const canConfigureUpi = session.permissions.includes('gym:upi_config_write');
  const canReadRevenue = session.permissions.includes('report:read_financial');

  const [submissions, setSubmissions] = useState<ManualUpiSubmissionDto[]>([]);
  const [revenue, setRevenue] = useState<RevenueReportDto | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [upiVpa, setUpiVpa] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [qrObjectKey, setQrObjectKey] = useState('gym-upi-qr-default.png');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!session.accessToken) return;
    setError(null);
    try {
      const [subs, cfg, rev] = await Promise.all([
        canVerify ? api.listManualUpiSubmissions() : Promise.resolve([]),
        api.getActiveUpiConfig(),
        canReadRevenue ? api.getRevenueReport() : Promise.resolve(null),
      ]);
      setSubmissions(subs);
      setRevenue(rev);
      if (cfg) {
        setDisplayName(cfg.businessDisplayName);
        setUpiVpa(cfg.upiVpa);
        setWhatsappNumber(cfg.whatsappNumber);
        setQrObjectKey(cfg.qrMediaObjectKey);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payment operations data');
    }
  }, [api, session.accessToken, canVerify, canReadRevenue]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSaveUpi(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await api.upsertUpiConfig({
        businessDisplayName: displayName.trim(),
        upiVpa: upiVpa.trim(),
        qrMediaObjectKey: qrObjectKey.trim(),
        whatsappNumber: whatsappNumber.trim(),
      });
      setFeedback('Gym UPI configuration saved.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save UPI configuration');
    }
  }

  async function handleVerify(submission: ManualUpiSubmissionDto, decision: 'APPROVE' | 'REJECT') {
    setError(null);
    setFeedback(null);
    try {
      const res = await api.verifyManualUpiSubmission(submission.id, {
        decision,
        ...(decision === 'APPROVE'
          ? {
              verifiedAmountPaise: submission.submittedAmountPaise,
              bankReference: submission.utrReference,
            }
          : { reason: 'Payment not found in bank statement' }),
      });
      setFeedback(
        decision === 'APPROVE'
          ? res.receipt
            ? `Verified. Ordinary receipt ${res.receipt.receiptNumber} issued.`
            : `Recorded (${res.submission.status}) — membership not activated.`
          : 'Submission rejected.',
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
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

      {canReadRevenue && revenue ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <SurfaceCard title="Net Revenue">
            <p className="text-2xl font-extrabold text-[var(--brand-primary)]">
              {formatInr(revenue.netRevenuePaise)}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {revenue.from} → {revenue.to}
            </p>
          </SurfaceCard>
          <SurfaceCard title="Total Verified">
            <p className="text-2xl font-extrabold">{formatInr(revenue.totalVerifiedPaise)}</p>
          </SurfaceCard>
          <SurfaceCard title="Outstanding Dues">
            <p className="text-2xl font-extrabold text-amber-300">
              {formatInr(revenue.totalOutstandingDuePaise)}
            </p>
          </SurfaceCard>
        </div>
      ) : null}

      {canConfigureUpi ? (
        <SurfaceCard title="Gym UPI Configuration" subtitle="Owner-only setting · Non-GST ordinary receipts">
          <form onSubmit={(e) => void handleSaveUpi(e)} className="grid gap-3 md:grid-cols-4">
            <input
              type="text"
              required
              placeholder="Business Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="UPI VPA (e.g. tfcigym@okaxis)"
              value={upiVpa}
              onChange={(e) => setUpiVpa(e.target.value)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="WhatsApp Number"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3 py-2 text-xs font-bold text-black"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save UPI Config</span>
            </button>
          </form>
        </SurfaceCard>
      ) : null}

      {canVerify ? (
        <SurfaceCard
          title="Manual UPI Verification Queue"
          subtitle="Verify against bank statement — partial payments never activate memberships"
        >
          {submissions.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">No manual UPI submissions found.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {submissions.map((sub) => (
                <div
                  key={sub.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3"
                >
                  <div>
                    <p className="font-bold">
                      {sub.memberName}{' '}
                      <span className="font-mono text-[var(--brand-primary)]">{sub.utrReference}</span>
                    </p>
                    <p className="text-[var(--text-secondary)]">
                      Due: {formatInr(sub.payableAmountPaise)} · Submitted:{' '}
                      {formatInr(sub.submittedAmountPaise)} · Status: {sub.status}
                    </p>
                  </div>
                  {sub.status === 'PENDING_VERIFICATION' || sub.status === 'SUBMITTED' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleVerify(sub, 'APPROVE')}
                        className="inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-emerald-500/20 px-3 py-1.5 font-bold text-emerald-300"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Verify &amp; Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleVerify(sub, 'REJECT')}
                        className="inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-rose-500/20 px-3 py-1.5 font-bold text-rose-300"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      ) : null}
    </div>
  );
}
