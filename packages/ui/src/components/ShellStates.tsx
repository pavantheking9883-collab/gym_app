import React from 'react';
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react';
import type { Locale, ThemeMode } from '@gym/types';
import { getDictionary } from '@gym/localization';

export interface CardProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}

export function SurfaceCard({ title, subtitle, children, className = '' }: CardProps) {
  return (
    <section
      className={`rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5 ${className}`}
    >
      {(title || subtitle) && (
        <header className="mb-3">
          {title && <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>}
          {subtitle && <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{subtitle}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

export function LoadingState({ locale = 'en' }: { locale?: Locale }) {
  const t = getDictionary(locale);
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[160px] flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-[var(--text-secondary)]"
    >
      <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-primary)]" />
      <span className="text-sm font-medium">{t.common.loading}</span>
    </div>
  );
}

export function EmptyState({
  locale = 'en',
  title,
  description,
}: {
  locale?: Locale;
  title?: string;
  description?: string;
}) {
  const t = getDictionary(locale);
  return (
    <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-center">
      <Inbox className="h-7 w-7 text-[var(--text-secondary)]" />
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
        {title ?? t.common.emptyTitle}
      </h3>
      <p className="max-w-sm text-sm text-[var(--text-secondary)]">
        {description ?? t.common.emptyDescription}
      </p>
    </div>
  );
}

export function ErrorState({ locale = 'en', onRetry }: { locale?: Locale; onRetry?: () => void }) {
  const t = getDictionary(locale);
  return (
    <div
      role="alert"
      className="flex min-h-[180px] flex-col items-center justify-center gap-3 rounded-[var(--radius-lg)] border border-[var(--status-danger)] bg-[var(--bg-surface)] p-6 text-center"
    >
      <AlertTriangle className="h-7 w-7 text-[var(--status-danger)]" />
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t.common.errorTitle}</h3>
      <p className="max-w-sm text-sm text-[var(--text-secondary)]">{t.common.errorDescription}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[44px] rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:opacity-90"
        >
          {t.common.retry}
        </button>
      )}
    </div>
  );
}

export function FoundationControls({
  locale,
  theme,
  onToggleLocale,
  onToggleTheme,
}: {
  locale: Locale;
  theme: ThemeMode;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
}) {
  const t = getDictionary(locale);
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onToggleLocale}
        aria-label={t.common.languageLabel}
        className="min-h-[40px] rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)]"
      >
        {locale === 'en' ? 'తెలుగు' : 'English'}
      </button>
      <button
        type="button"
        onClick={onToggleTheme}
        className="min-h-[40px] rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)]"
      >
        {theme === 'light' ? t.common.themeDark : t.common.themeLight}
      </button>
    </div>
  );
}
