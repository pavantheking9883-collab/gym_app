'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, QrCode, RefreshCw } from 'lucide-react';
import { ApiClientError, GymApiClient } from '@gym/api-client';
import type { AttendanceQrTokenDto, AttendanceRecordDto, AttendanceSummaryDto } from '@gym/types';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from './AuthSessionProvider';

export function MemberAttendanceView() {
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

  const [qr, setQr] = useState<AttendanceQrTokenDto | null>(null);
  const [records, setRecords] = useState<AttendanceRecordDto[]>([]);
  const [summary, setSummary] = useState<AttendanceSummaryDto | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refreshQr = useCallback(async () => {
    if (!session.accessToken) return;
    try {
      const issued = await api.getMyAttendanceQrToken();
      setQr(issued);
      setSecondsLeft(issued.ttlSeconds);
      setCopied(false);
      setError(null);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        handleUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to generate check-in QR token');
    }
  }, [api, session.accessToken, handleUnauthorized]);

  const loadHistory = useCallback(async () => {
    if (!session.accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getMyAttendance();
      setRecords(data.records);
      setSummary(data.summary);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        handleUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to load attendance history');
    } finally {
      setLoading(false);
    }
  }, [api, session.accessToken, handleUnauthorized]);

  async function handleCopyToken() {
    if (!qr?.token) return;
    try {
      await navigator.clipboard.writeText(qr.token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  useEffect(() => {
    void refreshQr();
    void loadHistory();
  }, [refreshQr, loadHistory]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setTimeout(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  return (
    <div className="space-y-5">
      {error ? (
        <div className="rounded-[var(--radius-md)] border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      ) : null}

      <SurfaceCard
        title="Check-In QR Pass"
        subtitle="Short-lived signed token (60s TTL, single-use replay protected)"
      >
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
              <QrCode className="h-8 w-8" />
            </span>
            <div>
              <p className="font-mono text-sm font-bold text-[var(--brand-primary)]">
                {qr?.memberCode ?? '—'}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {secondsLeft > 0 ? `Expires in ${secondsLeft}s` : 'Token expired — refresh to scan'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void refreshQr()}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 text-xs font-bold text-black"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh QR Token</span>
          </button>
        </div>

        {qr ? (
          <div className="mt-4 space-y-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Signed Check-In Token (Present to Staff Scanner)
              </p>
              <button
                type="button"
                onClick={() => void handleCopyToken()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--brand-primary)]/40 px-2 py-1 text-[10px] font-bold text-[var(--brand-primary)]"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <p className="break-all font-mono text-[11px] text-[var(--text-primary)]">{qr.token}</p>
          </div>
        ) : null}
      </SurfaceCard>

      {summary ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <SurfaceCard title="Monthly Visits">
            <p className="text-2xl font-extrabold text-[var(--brand-primary)]">
              {summary.totalVisits}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">{summary.month}</p>
          </SurfaceCard>
          <SurfaceCard title="Active Check-In">
            <p className="text-2xl font-extrabold">{summary.activeCheckIns}</p>
          </SurfaceCard>
          <SurfaceCard title="Last Visit">
            <p className="text-sm font-semibold">
              {summary.lastCheckInAt
                ? new Date(summary.lastCheckInAt).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                  })
                : 'No visits yet'}
            </p>
          </SurfaceCard>
        </div>
      ) : null}

      <SurfaceCard title="Attendance History">
        {loading ? (
          <p className="text-xs text-[var(--text-secondary)]">Loading attendance...</p>
        ) : records.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No attendance records for this month.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {records.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3"
              >
                <div>
                  <p className="font-semibold">{rec.attendanceDate}</p>
                  <p className="text-[var(--text-secondary)]">
                    In: {new Date(rec.checkedInAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    {rec.checkedOutAt
                      ? ` · Out: ${new Date(rec.checkedOutAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}`
                      : ''}
                  </p>
                </div>
                <span className="rounded-full bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 font-bold">
                  {rec.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
