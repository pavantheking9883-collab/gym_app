import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Dumbbell,
  Maximize2,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Video,
  X,
} from 'lucide-react';

export interface AthleticButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  fullWidth?: boolean;
}

export function AthleticButton({
  variant = 'primary',
  fullWidth = false,
  className = '',
  children,
  ...props
}: AthleticButtonProps) {
  const base =
    'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition active:scale-[0.98] disabled:opacity-50';
  const styles =
    variant === 'primary'
      ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)] hover:bg-[var(--brand-primary-hover)] shadow-sm'
      : variant === 'secondary'
        ? 'border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] hover:border-[var(--brand-primary)]'
        : 'text-[var(--brand-primary)] hover:opacity-80 px-2 min-h-[36px]';

  return (
    <button
      type="button"
      className={`${base} ${styles} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function ProgressRing({
  percent,
  size = 84,
  strokeWidth = 8,
  accent = 'success',
  label,
}: {
  percent: number;
  size?: number;
  strokeWidth?: number;
  accent?: 'success' | 'brand';
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const strokeColor = accent === 'success' ? 'var(--status-success)' : 'var(--brand-primary)';

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="var(--border-default)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="tabular-nums text-base font-extrabold text-[var(--text-primary)]">
          {Math.round(clamped)}%
        </span>
        {label && <span className="text-[10px] text-[var(--text-secondary)]">{label}</span>}
      </div>
    </div>
  );
}

export function QuickActionTile({
  icon,
  label,
  onClick,
  active = false,
}: {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-h-[44px] flex-col items-center gap-2 text-center focus:outline-none"
    >
      <span
        className={`flex h-12 w-12 items-center justify-center rounded-full border transition ${
          active
            ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
            : 'border-[var(--border-default)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] group-hover:border-[var(--brand-primary)]'
        }`}
      >
        {icon}
      </span>
      <span className="line-clamp-2 text-[11px] font-medium leading-tight text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
        {label}
      </span>
    </button>
  );
}

export function MembershipPassCard({
  planName,
  statusLabel,
  expiresLabel,
  memberCode,
  qrActionLabel,
  onOpenQr,
}: {
  planName: string;
  statusLabel: string;
  expiresLabel: string;
  memberCode: string;
  qrActionLabel: string;
  onOpenQr: () => void;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border-default)] bg-gradient-to-br from-[var(--bg-surface)] to-[var(--bg-surface-elevated)] p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-[var(--status-success)]/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--status-success)]">
              {statusLabel}
            </span>
            <span className="font-mono text-[11px] text-[var(--text-secondary)]">{memberCode}</span>
          </div>
          <h3 className="mt-2 truncate text-base font-bold text-[var(--text-primary)]">
            {planName}
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{expiresLabel}</p>
        </div>
        <button
          type="button"
          onClick={onOpenQr}
          className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-full bg-[var(--brand-primary)] px-4 py-2 text-xs font-bold text-[var(--brand-on-primary)] transition hover:bg-[var(--brand-primary-hover)]"
        >
          <QrCode className="h-4 w-4" />
          <span>{qrActionLabel}</span>
        </button>
      </div>
    </section>
  );
}

export function WorkoutProgramCard({
  title,
  modeLabel,
  modeTone = 'strength',
  meta,
  progressPercent,
  ctaLabel,
  onSelect,
}: {
  title: string;
  modeLabel: string;
  modeTone?: 'strength' | 'recovery';
  meta: string;
  progressPercent?: number;
  ctaLabel: string;
  onSelect: () => void;
}) {
  return (
    <article className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              modeTone === 'strength'
                ? 'bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]'
                : 'bg-[var(--status-success)]/15 text-[var(--status-success)]'
            }`}
          >
            {modeLabel}
          </span>
          <h3 className="mt-2 text-base font-bold text-[var(--text-primary)]">{title}</h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{meta}</p>
        </div>
        <button
          type="button"
          onClick={onSelect}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full bg-[var(--brand-primary)] px-3.5 py-1.5 text-xs font-bold text-[var(--brand-on-primary)]"
        >
          <span>{ctaLabel}</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
      {typeof progressPercent === 'number' && (
        <div className="mt-3">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)]">
            <div
              className="h-full rounded-full bg-[var(--brand-primary)] transition-all"
              style={{ width: `${Math.max(0, Math.min(100, progressPercent))}%` }}
            />
          </div>
        </div>
      )}
    </article>
  );
}

export function ExerciseListCard({
  name,
  targetMuscle,
  difficulty,
  prescription,
  completed,
  onOpenVideo,
  onToggleComplete,
}: {
  name: string;
  targetMuscle: string;
  difficulty: string;
  prescription: string;
  completed?: boolean;
  onOpenVideo: () => void;
  onToggleComplete?: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5">
      <button
        type="button"
        onClick={onOpenVideo}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-elevated)] text-[var(--brand-primary)]">
          <Dumbbell className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-[var(--text-primary)]">
            {name}
          </span>
          <span className="mt-0.5 block truncate text-xs text-[var(--text-secondary)]">
            {targetMuscle} · {difficulty}
          </span>
          <span className="mt-0.5 block text-[11px] font-semibold text-[var(--brand-primary)]">
            {prescription}
          </span>
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-1.5">
        {onToggleComplete && (
          <button
            type="button"
            onClick={onToggleComplete}
            aria-label={`Mark ${name} complete`}
            className={`flex h-10 w-10 items-center justify-center rounded-full border transition ${
              completed
                ? 'border-[var(--status-success)] bg-[var(--status-success)]/20 text-[var(--status-success)]'
                : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--brand-primary)]'
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenVideo}
          aria-label={`Watch ${name} video`}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface-elevated)] text-[var(--brand-primary)] hover:bg-[var(--brand-primary)] hover:text-[var(--brand-on-primary)]"
        >
          <Play className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export interface PortraitExerciseDetail {
  id: string;
  name: string;
  difficulty: string;
  durationLabel: string;
  sets: string;
  reps: string;
  restSeconds: number;
  videoUrl: string | null;
  instructions: string[];
  posture: string;
  commonMistakes: string[];
  safetyNotes: string;
}

export function PortraitExerciseVideoPlayer({
  exercise,
  labels,
}: {
  exercise: PortraitExerciseDetail;
  labels: {
    sets: string;
    reps: string;
    rest: string;
    startRest: string;
    resetRest: string;
    instructions: string;
    posture: string;
    mistakes: string;
    safety: string;
    noAsset: string;
    resume: string;
  };
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [lastSavedTime, setLastSavedTime] = useState(0);
  const [restRemaining, setRestRemaining] = useState(exercise.restSeconds);
  const [restRunning, setRestRunning] = useState(false);

  useEffect(() => {
    setRestRemaining(exercise.restSeconds);
    setRestRunning(false);
    setIsPlaying(false);
    setProgress(0);
  }, [exercise.id, exercise.restSeconds]);

  useEffect(() => {
    if (!restRunning) return;
    const timer = window.setInterval(() => {
      setRestRemaining((prev) => {
        if (prev <= 1) {
          setRestRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [restRunning]);

  function togglePlay() {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setIsPlaying(true);
    } else {
      el.pause();
      setLastSavedTime(el.currentTime);
      setIsPlaying(false);
    }
  }

  function handleResume() {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = lastSavedTime;
    void el.play();
    setIsPlaying(true);
  }

  function handleFullscreen() {
    const el = videoRef.current;
    if (!el) return;
    if (el.requestFullscreen) {
      void el.requestFullscreen();
    }
  }

  return (
    <div className="space-y-4">
      {/* Strict 9:16 Portrait Video Container — never stretched or cropped to landscape */}
      <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-2xl border border-[var(--border-default)] bg-black">
        <div className="relative aspect-[9/16] w-full">
          {exercise.videoUrl ? (
            <video
              ref={videoRef}
              src={exercise.videoUrl}
              playsInline
              className="h-full w-full object-contain"
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (v.duration > 0) {
                  setProgress((v.currentTime / v.duration) * 100);
                  setLastSavedTime(v.currentTime);
                }
              }}
              onEnded={() => setIsPlaying(false)}
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-b from-[var(--bg-surface-elevated)] to-[#0b0d12] p-5 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
                <Video className="h-7 w-7" />
              </span>
              <p className="text-sm font-bold text-[var(--text-primary)]">{exercise.name}</p>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {labels.noAsset}
              </p>
              <span className="rounded-full border border-[var(--border-default)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                9:16 Portrait Frame
              </span>
            </div>
          )}

          {/* Top Metadata Overlay */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent p-3">
            <span className="rounded-full bg-[var(--brand-primary)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand-on-primary)]">
              {exercise.difficulty}
            </span>
            <span className="rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-semibold text-white">
              {exercise.durationLabel}
            </span>
          </div>

          {/* Bottom Playback Controls */}
          <div className="absolute inset-x-0 bottom-0 space-y-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-3">
            <input
              type="range"
              aria-label="Video progress"
              min={0}
              max={100}
              value={progress}
              onChange={(e) => {
                const pct = Number(e.target.value);
                setProgress(pct);
                if (videoRef.current && videoRef.current.duration > 0) {
                  videoRef.current.currentTime = (pct / 100) * videoRef.current.duration;
                }
              }}
              className="h-1.5 w-full accent-[var(--brand-primary)]"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  disabled={!exercise.videoUrl}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--brand-primary)] text-[var(--brand-on-primary)] disabled:opacity-40"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                {lastSavedTime > 0 && exercise.videoUrl && (
                  <button
                    type="button"
                    onClick={handleResume}
                    className="rounded-full border border-white/20 bg-black/50 px-2.5 py-1 text-[10px] font-semibold text-white"
                  >
                    {labels.resume}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleFullscreen}
                disabled={!exercise.videoUrl}
                aria-label="Fullscreen"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white disabled:opacity-40"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sets / Reps / Rest Timer */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-2.5 text-center">
          <span className="block text-[10px] uppercase text-[var(--text-secondary)]">
            {labels.sets}
          </span>
          <span className="tabular-nums text-sm font-extrabold text-[var(--text-primary)]">
            {exercise.sets}
          </span>
        </div>
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-2.5 text-center">
          <span className="block text-[10px] uppercase text-[var(--text-secondary)]">
            {labels.reps}
          </span>
          <span className="tabular-nums text-sm font-extrabold text-[var(--text-primary)]">
            {exercise.reps}
          </span>
        </div>
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-2.5 text-center">
          <span className="block text-[10px] uppercase text-[var(--text-secondary)]">
            {labels.rest}
          </span>
          <span className="tabular-nums text-sm font-extrabold text-[var(--brand-primary)]">
            {restRemaining}s
          </span>
        </div>
      </div>

      <div className="flex gap-2">
        <AthleticButton variant="primary" fullWidth onClick={() => setRestRunning((r) => !r)}>
          <Clock className="h-4 w-4" />
          <span>{restRunning ? `${restRemaining}s` : labels.startRest}</span>
        </AthleticButton>
        <AthleticButton
          variant="secondary"
          onClick={() => {
            setRestRunning(false);
            setRestRemaining(exercise.restSeconds);
          }}
        >
          <RotateCcw className="h-4 w-4" />
          <span>{labels.resetRest}</span>
        </AthleticButton>
      </div>

      {/* Instructions, Posture, Common Mistakes, Safety */}
      <div className="space-y-2.5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3.5 text-xs">
        <div>
          <h4 className="font-bold text-[var(--text-primary)]">{labels.instructions}</h4>
          <ol className="mt-1 list-decimal space-y-1 pl-4 text-[var(--text-secondary)]">
            {exercise.instructions.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <div className="border-t border-[var(--border-default)] pt-2">
          <h4 className="font-bold text-[var(--text-primary)]">{labels.posture}</h4>
          <p className="mt-0.5 text-[var(--text-secondary)]">{exercise.posture}</p>
        </div>
        <div className="border-t border-[var(--border-default)] pt-2">
          <h4 className="flex items-center gap-1.5 font-bold text-[var(--status-warning)]">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>{labels.mistakes}</span>
          </h4>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[var(--text-secondary)]">
            {exercise.commonMistakes.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
        <div className="border-t border-[var(--border-default)] pt-2">
          <h4 className="flex items-center gap-1.5 font-bold text-[var(--status-success)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{labels.safety}</span>
          </h4>
          <p className="mt-0.5 text-[var(--text-secondary)]">{exercise.safetyNotes}</p>
        </div>
      </div>
    </div>
  );
}

export function TrackerMetricCard({
  icon,
  title,
  valueLabel,
  targetLabel,
  percent,
  onIncrement,
}: {
  icon: React.ReactNode;
  title: string;
  valueLabel: string;
  targetLabel: string;
  percent: number;
  onIncrement?: () => void;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-surface-elevated)] text-[var(--brand-primary)]">
          {icon}
        </span>
        {onIncrement && (
          <button
            type="button"
            onClick={onIncrement}
            aria-label={`Log ${title}`}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-default)] text-sm font-bold text-[var(--text-primary)] hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
          >
            +
          </button>
        )}
      </div>
      <div className="mt-3">
        <p className="truncate text-xs font-medium text-[var(--text-secondary)]">{title}</p>
        <p className="tabular-nums mt-0.5 text-base font-extrabold text-[var(--text-primary)]">
          {valueLabel}
        </p>
        <p className="text-[11px] text-[var(--text-secondary)]">{targetLabel}</p>
      </div>
      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)]">
        <div
          className="h-full rounded-full bg-[var(--status-success)] transition-all"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

export function MobileBottomSheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:rounded-3xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-default)] sm:hidden" />
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-[var(--border-default)] pb-2.5">
          <h3 className="text-base font-bold text-[var(--text-primary)]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
