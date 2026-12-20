'use client';

import React from 'react';
import { Film, Loader2 } from 'lucide-react';

export interface PortraitExerciseMediaPlayerProps {
  src: string | null;
  title: string;
  loading?: boolean;
  errorMessage?: string | null;
  emptyLabel: string;
  loadingLabel?: string;
}

export function PortraitExerciseMediaPlayer({
  src,
  title,
  loading = false,
  errorMessage = null,
  emptyLabel,
  loadingLabel = 'Loading video...',
}: PortraitExerciseMediaPlayerProps) {
  return (
    <div className="mx-auto w-full max-w-[280px] overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-canvas)]">
      <div className="relative aspect-[9/16] w-full bg-black">
        {loading ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-[var(--text-secondary)]">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-primary)]" />
            <span>{loadingLabel}</span>
          </div>
        ) : errorMessage ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-rose-400">
            <Film className="h-6 w-6" />
            <span>{errorMessage}</span>
          </div>
        ) : src ? (
          <video
            src={src}
            aria-label={title}
            controls
            playsInline
            preload="metadata"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-[var(--text-secondary)]">
            <Film className="h-6 w-6 text-[var(--brand-primary)]" />
            <span>{emptyLabel}</span>
          </div>
        )}
      </div>
    </div>
  );
}
