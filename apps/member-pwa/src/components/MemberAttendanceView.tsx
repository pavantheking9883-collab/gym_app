'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, CheckCircle2, Copy, QrCode, RefreshCw, X } from 'lucide-react';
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

  // Wall QR Scanner & Auto Check-In state
  const [wallStatus, setWallStatus] = useState<string | null>(null);
  const [wallLogs, setWallLogs] = useState<Array<{ id: string; time: string; date: string }>>([]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMsg, setScannerMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopScanner = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  }, []);

  const markWallCheckIn = useCallback(() => {
    const now = new Date();
    const entry = {
      id: `wall-${now.getTime()}`,
      date: now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      time: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };
    setWallLogs((prev) => {
      const alreadyToday = prev.some((p) => p.date === entry.date);
      if (alreadyToday) {
        setWallStatus(`Already checked in today (${entry.date})!`);
        return prev;
      }
      const next = [entry, ...prev].slice(0, 30);
      try {
        window.localStorage.setItem('tfci_wall_checkins_v1', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      setWallStatus(`Attendance marked at ${entry.time} (${entry.date})!`);
      return next;
    });
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(
        window.localStorage.getItem('tfci_wall_checkins_v1') ?? '[]',
      ) as Array<{ id: string; time: string; date: string }>;
      if (Array.isArray(saved)) setWallLogs(saved);
    } catch {
      // Ignore storage errors
    }
    if (typeof window !== 'undefined') {
      const checkin = new URLSearchParams(window.location.search).get('checkin');
      if (checkin === 'tfci-gym-wall') {
        markWallCheckIn();
      }
    }
    return () => stopScanner();
  }, [markWallCheckIn, stopScanner]);

  async function startCameraScanner() {
    setScannerMsg(null);
    setScannerOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      const BarcodeDetectorCtor = (
        window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
          };
        }
      ).BarcodeDetector;

      if (!BarcodeDetectorCtor) {
        setScannerMsg(
          'Live QR auto-detect is not supported on this browser — point at the wall QR and tap "Confirm Check-In" below, or scan using your phone camera app.',
        );
        return;
      }

      const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
      const scanLoop = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const results = await detector.detect(videoRef.current);
          const match = results.find((r) =>
            (r.rawValue ?? '').includes('tfci-gym-wall'),
          );
          if (match) {
            markWallCheckIn();
            stopScanner();
            return;
          }
        } catch {
          // Ignore single frame errors
        }
        window.requestAnimationFrame(() => void scanLoop());
      };
      window.requestAnimationFrame(() => void scanLoop());
    } catch {
      setScannerMsg(
        'Camera permission denied or unavailable. Please allow camera access or scan the wall QR with your normal phone camera.',
      );
    }
  }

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

      {/* Scan Gym Wall QR to Mark Attendance */}
      <SurfaceCard
        title="Scan Gym Wall QR (Self Check-In)"
        subtitle="Scan the TFC I GYM wall QR poster to mark today's attendance instantly"
      >
        <div className="space-y-3 text-xs">
          {wallStatus ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 p-3 font-bold text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{wallStatus}</span>
            </div>
          ) : null}

          {!scannerOpen ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void startCameraScanner()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-xs font-extrabold text-black"
              >
                <Camera className="h-4 w-4" />
                <span>Scan Wall QR</span>
              </button>
              <button
                type="button"
                onClick={markWallCheckIn}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--brand-primary)]/50 bg-[var(--brand-primary)]/10 px-4 py-2.5 text-xs font-bold text-[var(--brand-primary)]"
              >
                <Check className="h-4 w-4" />
                <span>Quick Check-In</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="relative overflow-hidden rounded-2xl border border-[var(--brand-primary)]/50 bg-black">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-56 w-full object-cover"
                />
                <button
                  type="button"
                  onClick={stopScanner}
                  aria-label="Close scanner"
                  className="absolute right-2.5 top-2.5 rounded-full bg-black/75 p-1.5 text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {scannerMsg ? (
                <p className="text-[11px] text-amber-200">{scannerMsg}</p>
              ) : (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Point your camera at the TFC I GYM wall QR poster...
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  markWallCheckIn();
                  stopScanner();
                }}
                className="w-full rounded-xl bg-[var(--brand-primary)] py-2 font-extrabold text-black"
              >
                Confirm Check-In
              </button>
            </div>
          )}

          {wallLogs.length > 0 ? (
            <div className="space-y-1.5 border-t border-[var(--border-default)] pt-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Recent Wall QR Check-Ins (This Device)
              </p>
              {wallLogs.slice(0, 5).map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-[11px]"
                >
                  <span className="font-semibold">{log.date}</span>
                  <span className="font-mono text-[var(--brand-primary)]">{log.time}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </SurfaceCard>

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
