'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ApiClientError, GymApiClient } from '@gym/api-client';
import { getDictionary } from '@gym/localization';
import type { Locale, PermissionKey, TrainerAssignedMemberDto } from '@gym/types';
import { SurfaceCard } from '@gym/ui';

export interface TrainerAssignedMembersWorkspaceProps {
  locale: Locale;
  accessToken: string | null;
  permissions: readonly PermissionKey[];
  apiBaseUrl?: string;
}

export function TrainerAssignedMembersWorkspace({
  locale,
  accessToken,
  permissions,
  apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000',
}: TrainerAssignedMembersWorkspaceProps) {
  const dict = getDictionary(locale);
  const t = dict.trainerMembers;
  const common = dict.common;
  const canReadAssigned = permissions.includes('member:read_assigned');

  const apiClient = useMemo(
    () =>
      new GymApiClient({
        baseUrl: apiBaseUrl,
        getLocale: () => locale,
        getAccessToken: () => accessToken,
      }),
    [accessToken, apiBaseUrl, locale],
  );

  const [items, setItems] = useState<TrainerAssignedMemberDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAssignedMembers = useCallback(async () => {
    if (!accessToken || !canReadAssigned) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.getMyAssignedMembers();
      setItems(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? `${err.errorCode}: ${err.message}`
          : common.errorDescription,
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, apiClient, canReadAssigned, common.errorDescription]);

  useEffect(() => {
    void loadAssignedMembers();
  }, [loadAssignedMembers]);

  if (!accessToken || !canReadAssigned) {
    return (
      <SurfaceCard title={t.title} subtitle={t.subtitle}>
        <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-4">
          <p className="text-sm font-semibold text-[var(--text-primary)]">{t.authRequiredTitle}</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.authRequiredDescription}</p>
        </div>
      </SurfaceCard>
    );
  }

  return (
    <SurfaceCard title={t.title} subtitle={t.subtitle}>
      <div className="space-y-4">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void loadAssignedMembers()}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t.refreshBtn}
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300"
          >
            {error}
          </div>
        ) : null}

        {loading && items.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--text-secondary)]">{common.loading}</p>
        ) : items.length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] p-6 text-center">
            <p className="text-sm font-semibold">{t.emptyTitle}</p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.emptyDescription}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] text-[var(--text-secondary)]">
                  <th className="px-3 py-2">{t.colMemberCode}</th>
                  <th className="px-3 py-2">{t.colFullName}</th>
                  <th className="px-3 py-2">{t.colStatus}</th>
                  <th className="px-3 py-2">{t.colBranch}</th>
                  <th className="px-3 py-2">{t.colAssignedAt}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.assignmentId}
                    className="border-b border-[var(--border-default)]/60 hover:bg-[var(--bg-surface-elevated)]/60"
                  >
                    <td className="px-3 py-2.5 font-mono font-semibold">{item.memberCode}</td>
                    <td className="px-3 py-2.5 font-medium">{item.fullName}</td>
                    <td className="px-3 py-2.5">{item.status}</td>
                    <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                      {item.branchName ?? '—'}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                      {item.assignedAt.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </SurfaceCard>
  );
}
