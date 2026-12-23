'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { AuthLevel, Locale, PermissionKey, RoleCode, ThemeMode } from '@gym/types';
import { clearPwaCachesOnLogout } from '../components/ServiceWorkerRegistrar';
import { isPublicUnauthenticatedRoute } from '../lib/unified-auth';

export interface UnifiedAuthSession {
  accessToken: string | null;
  userId: string | null;
  gymId: string | null;
  roles: RoleCode[];
  authLevel: AuthLevel | null;
  permissions: PermissionKey[];
}

export interface AuthSessionContextValue {
  session: UnifiedAuthSession;
  isRestoring: boolean;
  locale: Locale;
  theme: ThemeMode;
  apiBaseUrl: string;
  toggleLocale: () => void;
  toggleTheme: () => void;
  establishSession: (accessToken: string) => Promise<UnifiedAuthSession>;
  restoreSession: () => Promise<UnifiedAuthSession | null>;
  logout: () => Promise<void>;
  handleUnauthorized: () => void;
}

const EMPTY_SESSION: UnifiedAuthSession = {
  accessToken: null,
  userId: null,
  gymId: null,
  roles: [],
  authLevel: null,
  permissions: [],
};

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

export function AuthSessionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
  const [session, setSession] = useState<UnifiedAuthSession>(EMPTY_SESSION);
  const [isRestoring, setIsRestoring] = useState(() => !isPublicUnauthenticatedRoute(pathname));
  const [locale, setLocale] = useState<Locale>('en');
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const refreshInFlightRef = useRef<Promise<UnifiedAuthSession | null> | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.classList.toggle('light', theme === 'light');
  }, [theme]);

  const handleUnauthorized = useCallback(() => {
    setSession(EMPTY_SESSION);
    clearPwaCachesOnLogout();
  }, []);

  const establishSession = useCallback(
    async (accessToken: string): Promise<UnifiedAuthSession> => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 15000);
      let meRes: Response;
      try {
        meRes = await fetch(`${apiBaseUrl}/api/v1/auth/rbac/me`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          credentials: 'include',
          signal: controller.signal,
        });
      } finally {
        window.clearTimeout(timeoutId);
      }

      if (!meRes.ok) {
        if (meRes.status === 401) {
          handleUnauthorized();
        }
        throw new Error(`Session verification failed (${meRes.status})`);
      }

      const body = (await meRes.json()) as {
        data?: {
          userId: string;
          gymId: string;
          roles: RoleCode[];
          authLevel: AuthLevel;
          permissions: PermissionKey[];
        };
      };

      if (!body.data) {
        throw new Error('Malformed /auth/rbac/me response');
      }

      const nextSession: UnifiedAuthSession = {
        accessToken,
        userId: body.data.userId,
        gymId: body.data.gymId,
        roles: body.data.roles,
        authLevel: body.data.authLevel,
        permissions: body.data.permissions,
      };
      setSession(nextSession);
      if (typeof document !== 'undefined') {
        document.cookie = 'tfci_has_session=1; Path=/; Max-Age=2592000; SameSite=Lax';
      }
      return nextSession;
    },
    [apiBaseUrl, handleUnauthorized],
  );

  const restoreSession = useCallback((): Promise<UnifiedAuthSession | null> => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    setIsRestoring(true);
    const run = (async (): Promise<UnifiedAuthSession | null> => {
      try {
        const refreshRes = await fetch(`${apiBaseUrl}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
        });
        if (!refreshRes.ok) {
          setSession(EMPTY_SESSION);
          if (typeof document !== 'undefined') {
            document.cookie = 'tfci_has_session=; Path=/; Max-Age=0; SameSite=Lax';
          }
          return null;
        }
        const json = (await refreshRes.json()) as {
          data?: { accessToken?: string };
        };
        const token = json.data?.accessToken;
        if (!token) {
          setSession(EMPTY_SESSION);
          return null;
        }
        return await establishSession(token);
      } catch {
        setSession(EMPTY_SESSION);
        return null;
      } finally {
        refreshInFlightRef.current = null;
        setIsRestoring(false);
      }
    })();

    refreshInFlightRef.current = run;
    return run;
  }, [apiBaseUrl, establishSession]);

  useEffect(() => {
    if (session.accessToken) {
      setIsRestoring(false);
      return;
    }
    const hasSessionHint =
      typeof document !== 'undefined' && document.cookie.includes('tfci_has_session=1');
    if (isPublicUnauthenticatedRoute(pathname) && !hasSessionHint) {
      setIsRestoring(false);
      return;
    }
    void restoreSession();
  }, [pathname, restoreSession, session.accessToken]);

  const logout = useCallback(async () => {
    if (typeof document !== 'undefined') {
      document.cookie = 'tfci_has_session=; Path=/; Max-Age=0; SameSite=Lax';
    }
    const token = session.accessToken;
    try {
      await fetch(`${apiBaseUrl}/api/v1/auth/logout`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
      });
    } catch {
      // Clear local memory and caches regardless of network failure
    } finally {
      handleUnauthorized();
      router.replace('/');
    }
  }, [apiBaseUrl, handleUnauthorized, router, session.accessToken]);

  const value = useMemo<AuthSessionContextValue>(
    () => ({
      session,
      isRestoring,
      locale,
      theme,
      apiBaseUrl,
      toggleLocale: () => setLocale((l) => (l === 'en' ? 'te' : 'en')),
      toggleTheme: () => setTheme((m) => (m === 'light' ? 'dark' : 'light')),
      establishSession,
      restoreSession,
      logout,
      handleUnauthorized,
    }),
    [
      apiBaseUrl,
      establishSession,
      handleUnauthorized,
      isRestoring,
      locale,
      logout,
      restoreSession,
      session,
      theme,
    ],
  );

  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

export function useAuthSession(): AuthSessionContextValue {
  const ctx = useContext(AuthSessionContext);
  if (!ctx) {
    throw new Error('useAuthSession must be used within AuthSessionProvider');
  }
  return ctx;
}
