'use client';

import React, { useEffect, useState } from 'react';
import { Activity, Apple, Bell, Dumbbell, Home, QrCode, User } from 'lucide-react';
import { getDictionary } from '@gym/localization';
import type { Locale, ThemeMode } from '@gym/types';
import { MobileBottomSheet } from '@gym/ui';
import { MemberHomeView } from '../components/MemberHomeView';
import { MemberNutritionView } from '../components/MemberNutritionView';
import { MemberProfileView } from '../components/MemberProfileView';
import { MemberTrackersView } from '../components/MemberTrackersView';
import { MemberWorkoutView } from '../components/MemberWorkoutView';
import { getMemberCopy } from '../data/member-preview-data';

type MemberTab = 'home' | 'workout' | 'nutrition' | 'trackers' | 'profile';

export default function MemberShellPage() {
  const [locale, setLocale] = useState<Locale>('en');
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [activeTab, setActiveTab] = useState<MemberTab>('home');
  const [qrOpen, setQrOpen] = useState(false);
  const [sessionConfirmed, setSessionConfirmed] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.classList.toggle('light', theme === 'light');
  }, [theme]);

  const t = getDictionary(locale);
  const copy = getMemberCopy(locale);

  const tabs: Array<{ id: MemberTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t.memberNav.home, icon: <Home className="h-5 w-5" /> },
    { id: 'workout', label: t.memberNav.workout, icon: <Dumbbell className="h-5 w-5" /> },
    { id: 'nutrition', label: t.memberNav.nutrition, icon: <Apple className="h-5 w-5" /> },
    { id: 'trackers', label: t.memberNav.trackers, icon: <Activity className="h-5 w-5" /> },
    { id: 'profile', label: t.memberNav.profile, icon: <User className="h-5 w-5" /> },
  ];

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-hidden bg-[var(--bg-canvas)] pb-24 pt-[env(safe-area-inset-top)] md:max-w-2xl">
      {/* Compact Header on Inner Tabs (Home uses seamless overlaid Hero Header) */}
      {activeTab !== 'home' && (
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/95 px-4 py-3 backdrop-blur">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--brand-primary)]">
              <Dumbbell className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-extrabold leading-none tracking-tight text-[var(--text-primary)]">
                TFC <span className="text-[var(--brand-primary)]">I</span>
              </p>
              <p className="mt-0.5 truncate text-[9px] font-semibold tracking-[0.12em] text-[var(--text-secondary)]">
                {copy.brandSub}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              aria-label={copy.qrCheckIn}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] hover:text-[var(--brand-primary)]"
            >
              <Bell className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-label="Open profile"
              className="h-9 w-9 overflow-hidden rounded-full border-2 border-[var(--brand-primary)]/70 bg-[var(--bg-surface-elevated)]"
            >
              <img
                src="/images/member-avatar.jpg"
                alt="Member profile"
                className="h-full w-full object-cover"
              />
            </button>
          </div>
        </header>
      )}

      {/* Main Content */}
      <main className="flex-1 px-4 py-4">
        {activeTab === 'home' && (
          <MemberHomeView
            locale={locale}
            copy={copy}
            sessionConfirmed={sessionConfirmed}
            onToggleConfirmSession={() => setSessionConfirmed((s) => !s)}
            onNavigateTab={setActiveTab}
            onOpenQrSheet={() => setQrOpen(true)}
          />
        )}
        {activeTab === 'workout' && <MemberWorkoutView copy={copy} />}
        {activeTab === 'nutrition' && <MemberNutritionView copy={copy} />}
        {activeTab === 'trackers' && <MemberTrackersView copy={copy} />}
        {activeTab === 'profile' && (
          <MemberProfileView
            copy={copy}
            locale={locale}
            theme={theme}
            onToggleLocale={() => setLocale((l) => (l === 'en' ? 'te' : 'en'))}
            onToggleTheme={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
            onOpenQrSheet={() => setQrOpen(true)}
          />
        )}
      </main>

      {/* QR Check-In Bottom Sheet */}
      <MobileBottomSheet open={qrOpen} title={copy.qrModalTitle} onClose={() => setQrOpen(false)}>
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <div className="flex h-44 w-44 items-center justify-center rounded-2xl border-2 border-[var(--brand-primary)] bg-white p-3 text-[#0b0d12]">
            <QrCode className="h-32 w-32" />
          </div>
          <p className="font-mono text-xs font-bold text-[var(--brand-primary)]">
            MEMBER PASS · IP-2041
          </p>
          <p className="max-w-xs text-xs leading-relaxed text-[var(--text-secondary)]">
            {copy.qrModalHint}
          </p>
        </div>
      </MobileBottomSheet>

      {/* Fixed 5-Tab Bottom Navigation */}
      <nav
        aria-label="Member primary navigation"
        className="fixed bottom-0 left-0 right-0 z-30 mx-auto flex w-full max-w-md border-t border-[var(--border-default)] bg-[var(--bg-surface)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:max-w-2xl"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-[60px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                isActive
                  ? 'text-[var(--brand-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.icon}
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
