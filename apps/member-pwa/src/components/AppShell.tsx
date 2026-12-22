'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Dumbbell, LogOut, Menu, ShieldAlert } from 'lucide-react';
import { getDictionary } from '@gym/localization';
import { FoundationControls, MobileBottomSheet, SurfaceCard } from '@gym/ui';
import {
  type WorkspaceKey,
  getPermittedNavItems,
  isNavItemActive,
  isRoleAuthorizedForWorkspace,
  resolveWorkspaceRouteForRoles,
} from '../lib/unified-auth';
import { useAuthSession } from './AuthSessionProvider';

export interface AppShellProps {
  workspace: WorkspaceKey;
  title: string;
  children: React.ReactNode;
}

export function AppShell({ workspace, title, children }: AppShellProps) {
  const pathname = usePathname();
  const { session, isRestoring, locale, theme, toggleLocale, toggleTheme, logout } =
    useAuthSession();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const dict = getDictionary(locale);
  const t = dict.unifiedPwa;

  const navItems = getPermittedNavItems(workspace, session.permissions);
  const primaryMobileNav = navItems.slice(0, 4);
  const extraMobileNav = navItems.slice(4);
  const authorized =
    Boolean(session.accessToken) && isRoleAuthorizedForWorkspace(session.roles, workspace);
  const defaultRoute = resolveWorkspaceRouteForRoles(session.roles);
  const isSuperAdmin = session.roles.includes('SUPER_ADMIN');

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[var(--border-default)] bg-[var(--bg-surface)] md:flex md:flex-col">
        <div className="flex items-center gap-2.5 border-b border-[var(--border-default)] px-5 py-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
            <Dumbbell className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <Link href="/" className="block truncate text-sm font-extrabold">
              TFC <span className="text-[var(--brand-primary)]">I</span>
            </Link>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">{title}</p>
          </div>
        </div>

        <nav aria-label="Workspace sidebar" className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const active = isNavItemActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-[var(--bg-surface-elevated)] font-bold text-[var(--brand-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--brand-primary)]'
                }`}
              >
                {item.displayLabel ?? t[item.labelKey]}
              </Link>
            );
          })}
        </nav>

        {session.accessToken ? (
          <div className="border-t border-[var(--border-default)] p-3">
            <button
              type="button"
              onClick={() => void logout()}
              className="flex w-full items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <LogOut className="h-4 w-4" />
              <span>{t.logoutBtn}</span>
            </button>
          </div>
        ) : null}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {/* Shared Header */}
        <header className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/95 px-4 py-2 backdrop-blur md:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link href="/" className="text-sm font-extrabold md:hidden">
              TFC <span className="text-[var(--brand-primary)]">I</span>
            </Link>
            <span className="truncate text-sm font-semibold">{title}</span>
            {session.roles[0] ? (
              <span className="rounded-full border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--brand-primary)]">
                {session.roles[0]}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <FoundationControls
              locale={locale}
              theme={theme}
              onToggleLocale={toggleLocale}
              onToggleTheme={toggleTheme}
            />
            {session.accessToken ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] md:hidden"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{t.logoutBtn}</span>
              </button>
            ) : null}
          </div>
        </header>

        {/* Main Content / Auth & Role Gate */}
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-6">
          {isRestoring ? (
            <SurfaceCard title={title}>
              <p className="text-xs text-[var(--text-secondary)]">{t.restoringSession}</p>
            </SurfaceCard>
          ) : !session.accessToken ? (
            <SurfaceCard title={t.authRequiredTitle} subtitle={t.authRequiredBody}>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/login"
                  className="rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 text-xs font-bold text-black"
                >
                  {t.loginBtn}
                </Link>
                <Link
                  href="/"
                  className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-4 py-2 text-xs font-semibold"
                >
                  {t.navHome}
                </Link>
              </div>
            </SurfaceCard>
          ) : !authorized ? (
            <SurfaceCard title={t.accessDeniedTitle} subtitle={t.accessDeniedBody}>
              <div className="space-y-3 text-xs">
                <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-rose-500/40 bg-rose-500/10 p-3 text-rose-300">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>{isSuperAdmin ? t.superAdminNotice : t.accessDeniedBody}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {defaultRoute ? (
                    <Link
                      href={defaultRoute}
                      className="rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 font-bold text-black"
                    >
                      {t.openWorkspaceBtn}
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-4 py-2 font-semibold"
                  >
                    {t.logoutBtn}
                  </button>
                </div>
              </div>
            </SurfaceCard>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation + Drawer */}
      {authorized ? (
        <nav
          aria-label="Mobile navigation"
          className="fixed right-0 bottom-0 left-0 z-30 flex items-center justify-around border-t border-[var(--border-default)] bg-[var(--bg-surface)]/95 px-2 py-2 backdrop-blur md:hidden"
        >
          {primaryMobileNav.map((item) => {
            const active = isNavItemActive(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`min-w-0 truncate px-2 py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'text-[var(--brand-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--brand-primary)]'
                }`}
              >
                {item.displayLabel ?? t[item.labelKey]}
              </Link>
            );
          })}
          {extraMobileNav.length > 0 ? (
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              <Menu className="h-3.5 w-3.5" />
              <span>{t.moreMenu}</span>
            </button>
          ) : null}
        </nav>
      ) : null}

      <MobileBottomSheet open={drawerOpen} title={t.moreMenu} onClose={() => setDrawerOpen(false)}>
        <div className="space-y-2">
          {extraMobileNav.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              onClick={() => setDrawerOpen(false)}
              className="block rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-2.5 text-sm font-medium"
            >
              {t[item.labelKey]}
            </Link>
          ))}
        </div>
      </MobileBottomSheet>
    </div>
  );
}
