'use client';

import React, { useEffect, useState } from 'react';
import { Download, Smartphone, Sparkles } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PwaInstallBanner() {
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
        <span>App Mode Active</span>
      </div>
    );
  }

  const androidApkUrl =
    process.env.NEXT_PUBLIC_ANDROID_APK_URL ??
    'https://github.com/pavantheking9883-collab/gym_app/releases/download/latest-apk/TFC-I-GYM.apk';

  return (
    <div className="space-y-2.5 rounded-2xl border border-[var(--brand-primary)]/35 bg-[var(--bg-surface)] p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-black">
            <Smartphone className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold text-[var(--text-primary)]">
              Install TFC I GYM App
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {installedMsg
                ? 'Installed! Open directly from your home screen.'
                : isIos && !deferredPrompt
                  ? 'Tap Share → Add to Home Screen.'
                  : 'Get direct Android APK for native gym alerts.'}
            </p>
          </div>
        </div>

        {!isIos ? (
          <a
            href={androidApkUrl}
            target="_blank"
            rel="noopener noreferrer"
            download="TFC-I-GYM.apk"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-extrabold text-black transition hover:brightness-110"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download APK</span>
          </a>
        ) : deferredPrompt ? (
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-extrabold text-black transition hover:brightness-110"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Install</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
