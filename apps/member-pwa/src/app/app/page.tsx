'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getDictionary } from '@gym/localization';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from '../../components/AuthSessionProvider';
import { resolveWorkspaceRouteForRoles } from '../../lib/unified-auth';

export default function AppLandingResolverPage() {
  const router = useRouter();
  const { session, isRestoring, locale, logout } = useAuthSession();
  const t = getDictionary(locale).unifiedPwa;

  const target = session.accessToken ? resolveWorkspaceRouteForRoles(session.roles) : null;

  useEffect(() => {
    if (!isRestoring && target) {
      router.replace(target);
    }
  }, [isRestoring, router, target]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] px-4 py-8 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md">
        {isRestoring ? (
          <SurfaceCard title="TFC I">
            <p className="text-xs text-[var(--text-secondary)]">{t.restoringSession}</p>
          </SurfaceCard>
        ) : !session.accessToken ? (
          <SurfaceCard title={t.authRequiredTitle} subtitle={t.authRequiredBody}>
            <Link
              href="/login"
              className="inline-block rounded bg-[var(--brand-primary)] px-4 py-2 text-xs font-bold text-black"
            >
              {t.loginBtn}
            </Link>
          </SurfaceCard>
        ) : session.roles.includes('SUPER_ADMIN') ? (
          <SurfaceCard title={t.accessDeniedTitle} subtitle={t.superAdminNotice}>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded border border-[var(--border-default)] px-4 py-2 text-xs font-semibold"
            >
              {t.logoutBtn}
            </button>
          </SurfaceCard>
        ) : (
          <SurfaceCard title="TFC I">
            <p className="text-xs text-[var(--text-secondary)]">{t.restoringSession}</p>
          </SurfaceCard>
        )}
      </div>
    </div>
  );
}
