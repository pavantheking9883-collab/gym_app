'use client';

import React, { useEffect, useState } from 'react';
import { Download, Smartphone, Sparkles } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PwaInstallBanner({ compact = false }: { compact?: boolean }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [installedMsg, setInstalledMsg] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(Boolean(standalone));
    setIsIos(/iPad|iPhone|iPod/.test(window.navigator.userAgent));

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstalledMsg(true);
    }
    setDeferredPrompt(null);
  }

  if (isStandalone) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300">
        <Sparkles className="h-3.5 w-3.5" />
        <span>PWA App Mode Active</span>
      </div>
    );
  }

  if (compact) {
    if (!deferredPrompt) return null;
    return (
      <button
        type="button"
        onClick={() => void handleInstall()}
        className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--brand-primary)]/50 bg-[var(--brand-primary)]/15 px-3 py-2 text-xs font-bold text-[var(--brand-primary)] transition hover:bg-[var(--brand-primary)]/25"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--brand-primary)]/35 bg-gradient-to-r from-[var(--brand-primary)]/15 via-[var(--bg-surface)] to-[var(--bg-surface-elevated)] p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-black">
          <Smartphone className="h-5 w-5" />
        </span>
        <div>
          <p className="text-xs font-extrabold tracking-wide text-[var(--text-primary)]">
            Install TFC I Gym App (Direct PWA)
          </p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {installedMsg
              ? 'Installed! Open TFC I directly from your home screen.'
              : isIos && !deferredPrompt
                ? 'On iPhone/iPad: tap Share → Add to Home Screen for instant app launch.'
                : 'Open directly from your mobile home screen — fast, sleek, and app-like.'}
          </p>
        </div>
      </div>

      {deferredPrompt ? (
        <button
          type="button"
          onClick={() => void handleInstall()}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 text-xs font-extrabold text-black shadow-lg shadow-yellow-500/20 transition hover:brightness-110"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Install &amp; Open App</span>
        </button>
      ) : null}
    </div>
  );
}
