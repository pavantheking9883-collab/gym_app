'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Download, Printer, QrCode, UserCheck } from 'lucide-react';
import { GymApiClient } from '@gym/api-client';
import type { AttendanceRecordDto } from '@gym/types';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from './AuthSessionProvider';

export function AttendanceOperationsWorkspace() {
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

  const [qrToken, setQrToken] = useState('');
  const [memberCode, setMemberCode] = useState('');
  const [mode, setMode] = useState<'CHECK_IN' | 'CHECK_OUT'>('CHECK_IN');
  const [records, setRecords] = useState<AttendanceRecordDto[]>([]);
  const [totalVisits, setTotalVisits] = useState(0);
  const [currentlyCheckedIn, setCurrentlyCheckedIn] = useState(0);
  const [fromDate, setFromDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canAssist = session.permissions.includes('attendance:checkin_assist');
  const wallCheckinUrl = 'https://tfci-gym-pwa.vercel.app/app/member/attendance?checkin=tfci-gym-wall';
  const wallQrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=12&data=${encodeURIComponent(wallCheckinUrl)}`;
  const [copiedWallUrl, setCopiedWallUrl] = useState(false);

  async function handleCopyWallUrl() {
    try {
      await navigator.clipboard.writeText(wallCheckinUrl);
      setCopiedWallUrl(true);
      window.setTimeout(() => setCopiedWallUrl(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  const loadReport = useCallback(async () => {
    if (!session.accessToken) return;
    try {
      const report = await api.getAttendanceReport({ from: fromDate, to: toDate });
      setRecords(report.records);
      setTotalVisits(report.totalVisits);
      setCurrentlyCheckedIn(report.currentlyCheckedIn);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attendance report');
    }
  }, [api, session.accessToken, fromDate, toDate]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  async function handleScan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const res = await api.scanAttendanceQr(qrToken.trim(), 'AUTO');
      setQrToken('');
      setFeedback(`${res.action}: ${res.memberName} (${res.memberCode})`);
      await loadReport();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'QR scan rejected');
    }
  }

  async function handleStaffAssist(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const res = await api.staffAssistAttendance({ memberCode: memberCode.trim(), mode });
      setMemberCode('');
      setFeedback(`${res.action}: ${res.memberName} (${res.memberCode})`);
      await loadReport();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Staff assist check-in rejected');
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

      {/* Printable Gym Wall QR Poster — Stick on Gym Wall for Member Self Check-In */}
      <SurfaceCard
        title="Gym Wall QR Poster (Stick on Wall)"
        subtitle="Members scan this QR with their phone camera or inside the app to mark daily attendance"
      >
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-[var(--brand-primary)]/40 bg-white p-5 text-center text-black sm:flex-row sm:text-left">
          <img
            src={wallQrImageUrl}
            alt="TFC I GYM Wall Attendance QR Code"
            className="h-44 w-44 shrink-0 rounded-xl border-2 border-black bg-white p-1"
          />
          <div className="space-y-2.5">
            <div>
              <p className="text-lg font-extrabold tracking-tight text-black">TFC I GYM</p>
              <p className="text-xs font-bold text-neutral-700">
                Scan this QR code to mark today&apos;s attendance
              </p>
              <p className="mt-1 break-all font-mono text-[10px] text-neutral-500">
                {wallCheckinUrl}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 print:hidden sm:justify-start">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-black px-3.5 py-2 text-xs font-extrabold text-[#facc15]"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Poster</span>
              </button>
              <a
                href={wallQrImageUrl}
                download="TFC-I-GYM-Wall-QR.png"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-black/20 bg-neutral-100 px-3.5 py-2 text-xs font-bold text-black"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download QR</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyWallUrl()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-black/20 bg-neutral-100 px-3.5 py-2 text-xs font-bold text-black"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedWallUrl ? 'Copied!' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        </div>
      </SurfaceCard>

      <div className="grid gap-3 sm:grid-cols-2">
        <SurfaceCard title="Total Visits (Selected Range)">
          <p className="text-3xl font-extrabold text-[var(--brand-primary)]">{totalVisits}</p>
        </SurfaceCard>
        <SurfaceCard title="Currently Checked In">
          <p className="text-3xl font-extrabold">{currentlyCheckedIn}</p>
        </SurfaceCard>
      </div>

      {canAssist ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <SurfaceCard
            title="Validate Member QR Token"
            subtitle="Server verifies HMAC signature, expiry & replay nonce"
          >
            <form onSubmit={(e) => void handleScan(e)} className="space-y-3">
              <textarea
                required
                rows={3}
                placeholder="Paste scanned member QR token..."
                value={qrToken}
                onChange={(e) => setQrToken(e.target.value)}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 text-xs font-bold text-black"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Verify &amp; Record Scan</span>
              </button>
            </form>
          </SurfaceCard>

          <SurfaceCard
            title="Front-Desk Staff Assist"
            subtitle="Lookup by member code — backend still enforces active membership"
          >
            <form onSubmit={(e) => void handleStaffAssist(e)} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Member Code (e.g. TFC-0001)"
                value={memberCode}
                onChange={(e) => setMemberCode(e.target.value)}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              />
              <div className="flex gap-2">
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'CHECK_IN' | 'CHECK_OUT')}
                  className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                >
                  <option value="CHECK_IN">Check In</option>
                  <option value="CHECK_OUT">Check Out</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 text-xs font-bold text-black"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Submit</span>
                </button>
              </div>
            </form>
          </SurfaceCard>
        </div>
      ) : null}

      <SurfaceCard title="Attendance Report">
        <div className="mb-3 flex flex-wrap gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
          />
        </div>
        {records.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No attendance records in this date range.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {records.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3"
              >
                <div>
                  <p className="font-bold">
                    {r.memberName}{' '}
                    <span className="font-mono text-[var(--brand-primary)]">{r.memberCode}</span>
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    {r.attendanceDate} · {r.method} · In:{' '}
                    {new Date(r.checkedInAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    {r.checkedOutAt
                      ? ` · Out: ${new Date(r.checkedOutAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}`
                      : ''}
                  </p>
                </div>
                <span className="rounded-full bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 font-bold">
                  {r.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
