'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeft,
  CreditCard,
  Dumbbell,
  Home,
  IdCard,
  LogOut,
  Menu,
  QrCode,
  Settings,
  ShieldAlert,
  User,
  Users,
  Utensils,
} from 'lucide-react';
import { getDictionary } from '@gym/localization';
import { MobileBottomSheet, SurfaceCard } from '@gym/ui';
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

function renderNavIcon(key: string) {
  switch (key) {
    case 'home':
    case 'dashboard':
      return <Home className="h-4 w-4 shrink-0" />;
    case 'workout':
    case 'exercises':
      return <Dumbbell className="h-4 w-4 shrink-0" />;
    case 'nutrition':
      return <Utensils className="h-4 w-4 shrink-0" />;
    case 'profile':
      return <User className="h-4 w-4 shrink-0" />;
    case 'members':
    case 'staff':
      return <Users className="h-4 w-4 shrink-0" />;
    case 'memberships':
      return <IdCard className="h-4 w-4 shrink-0" />;
    case 'attendance':
      return <QrCode className="h-4 w-4 shrink-0" />;
    case 'payments':
    case 'financials':
      return <CreditCard className="h-4 w-4 shrink-0" />;
    case 'settings':
      return <Settings className="h-4 w-4 shrink-0" />;
    default:
      return <Dumbbell className="h-4 w-4 shrink-0" />;
  }
}

export function AppShell({ workspace, title, children }: AppShellProps) {
  const pathname = usePathname();
  const { session, isRestoring, locale, logout } = useAuthSession();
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
  const workspaceRoots = new Set([
    '/app/member',
    '/app/trainer',
    '/app/staff',
    '/app/admin',
    '/app/owner',
  ]);
  const showBackButton = Boolean(pathname && !workspaceRoots.has(pathname));
  const backTarget =
    workspace === 'member'
      ? pathname?.startsWith('/app/member/membership') ||
        pathname?.startsWith('/app/member/attendance') ||
        pathname?.startsWith('/app/member/payments')
        ? '/app/member/profile'
        : '/app/member'
      : `/app/${workspace}`;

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
                className={`flex items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-[var(--bg-surface-elevated)] font-bold text-[var(--brand-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--brand-primary)]'
                }`}
              >
                {renderNavIcon(item.key)}
                <span>{item.displayLabel ?? t[item.labelKey]}</span>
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
        {/* Shared Header — Logo + Single Name + Back Button on sub-pages */}
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/95 px-4 py-2 backdrop-blur md:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {showBackButton ? (
              <Link
                href={backTarget}
                aria-label="Back"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-primary)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
            ) : (
              <img
                src="/images/app-logo.png"
                alt="TFC I GYM"
                className="h-8 w-8 shrink-0 rounded-lg bg-black object-contain md:hidden"
              />
            )}
            <span className="truncate text-sm font-extrabold tracking-tight">{title}</span>
          </div>

          <div className="flex items-center gap-2">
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
                className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition ${
                  active
                    ? 'font-extrabold text-[var(--brand-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--brand-primary)]'
                }`}
              >
                {renderNavIcon(item.key)}
                <span className="truncate">{item.displayLabel ?? t[item.labelKey]}</span>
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
