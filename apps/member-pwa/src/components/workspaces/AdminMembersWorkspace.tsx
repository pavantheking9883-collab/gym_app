'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Pencil, Plus, RefreshCw, Search, UserCheck, Users } from 'lucide-react';
import { ApiClientError, GymApiClient } from '@gym/api-client';
import { getDictionary } from '@gym/localization';
import type {
  AdminMemberDetailDto,
  AdminMemberSummaryDto,
  Locale,
  MemberAccountStatus,
  PaginatedMembersResponseDto,
  PermissionKey,
  TrainerSummaryDto,
} from '@gym/types';
import { SurfaceCard } from '@gym/ui';

export interface AdminMembersWorkspaceProps {
  locale: Locale;
  accessToken: string | null;
  permissions: readonly PermissionKey[];
  apiBaseUrl?: string;
}

const ALL_STATUSES: MemberAccountStatus[] = [
  'LEAD',
  'REGISTERED',
  'ONBOARDING',
  'ACTIVE',
  'INACTIVE',
  'SUSPENDED',
];

const STATUS_BADGE_CLASS: Record<MemberAccountStatus, string> = {
  LEAD: 'border-sky-500/40 bg-sky-500/10 text-sky-400',
  REGISTERED: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-400',
  ONBOARDING: 'border-amber-500/40 bg-amber-500/10 text-amber-400',
  ACTIVE: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400',
  INACTIVE: 'border-zinc-500/40 bg-zinc-500/10 text-zinc-400',
  SUSPENDED: 'border-rose-500/40 bg-rose-500/10 text-rose-400',
};

export function formatStatusLabel(
  status: MemberAccountStatus,
  t: ReturnType<typeof getDictionary>['adminMembers'],
): string {
  const map: Record<MemberAccountStatus, string> = {
    LEAD: t.statusLEAD,
    REGISTERED: t.statusREGISTERED,
    ONBOARDING: t.statusONBOARDING,
    ACTIVE: t.statusACTIVE,
    INACTIVE: t.statusINACTIVE,
    SUSPENDED: t.statusSUSPENDED,
  };
  return map[status];
}

export function AdminMembersWorkspace({
  locale,
  accessToken,
  permissions,
  apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000',
}: AdminMembersWorkspaceProps) {
  const t = getDictionary(locale).adminMembers;
  const common = getDictionary(locale).common;

  const canRead = permissions.includes('member:read');
  const canWrite = permissions.includes('member:write');
  const canSuspend = permissions.includes('member:suspend');
  const canAssignTrainer = permissions.includes('trainer:assign');
  const canReadTrainers = permissions.includes('trainer:read');

  const apiClient = useMemo(
    () =>
      new GymApiClient({
        baseUrl: apiBaseUrl,
        getLocale: () => locale,
        getAccessToken: () => accessToken,
      }),
    [accessToken, apiBaseUrl, locale],
  );

  // Directory & filter state
  const [tab, setTab] = useState<'all' | 'leads'>('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<MemberAccountStatus | ''>('');
  const [branchFilter, setBranchFilter] = useState('');
  const [registeredFrom, setRegisteredFrom] = useState('');
  const [registeredTo, setRegisteredTo] = useState('');
  const [page, setPage] = useState(1);

  const [listData, setListData] = useState<PaginatedMembersResponseDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Detail modal/panel state
  const [selectedMember, setSelectedMember] = useState<AdminMemberDetailDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Lifecycle & Trainer assignment state
  const [lifecycleReason, setLifecycleReason] = useState('');
  const [pendingLifecycleAction, setPendingLifecycleAction] = useState<
    'SUSPEND' | 'DEACTIVATE' | 'REACTIVATE' | null
  >(null);
  const [lifecycleSubmitting, setLifecycleSubmitting] = useState(false);
  const [lifecycleFeedback, setLifecycleFeedback] = useState<{
    type: 'ok' | 'err';
    message: string;
  } | null>(null);

  const [trainers, setTrainers] = useState<TrainerSummaryDto[]>([]);
  const [selectedTrainerId, setSelectedTrainerId] = useState('');
  const [trainerSubmitting, setTrainerSubmitting] = useState(false);
  const [trainerFeedback, setTrainerFeedback] = useState<{
    type: 'ok' | 'err';
    message: string;
  } | null>(null);

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createStatus, setCreateStatus] = useState<'LEAD' | 'REGISTERED' | 'ONBOARDING'>(
    'REGISTERED',
  );
  const [createFullName, setCreateFullName] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createDob, setCreateDob] = useState('');
  const [createGender, setCreateGender] = useState('');
  const [createHeightCm, setCreateHeightCm] = useState('');
  const [createBranchId, setCreateBranchId] = useState('');
  const [createEmergencyName, setCreateEmergencyName] = useState('');
  const [createEmergencyPhone, setCreateEmergencyPhone] = useState('');
  const [createLocale, setCreateLocale] = useState<Locale>('en');
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit form state
  const [editingMember, setEditingMember] = useState<AdminMemberSummaryDto | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editGender, setEditGender] = useState('');
  const [editHeightCm, setEditHeightCm] = useState('');
  const [editBranchId, setEditBranchId] = useState('');
  const [editEmergencyName, setEditEmergencyName] = useState('');
  const [editEmergencyPhone, setEditEmergencyPhone] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const effectiveStatus = tab === 'leads' ? 'LEAD' : statusFilter || undefined;

  const knownBranches = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of listData?.items ?? []) {
      if (item.branchId && item.branchName) {
        map.set(item.branchId, item.branchName);
      }
    }
    return Array.from(map.entries());
  }, [listData]);

  const loadMembers = useCallback(async () => {
    if (!accessToken || !canRead) {
      setListData(null);
      return;
    }
    setLoading(true);
    setListError(null);
    try {
      const res = await apiClient.listMembers({
        page,
        limit: 10,
        search: search.trim() || undefined,
        status: effectiveStatus,
        branchId: branchFilter.trim() || undefined,
        registeredFrom: registeredFrom || undefined,
        registeredTo: registeredTo || undefined,
      });
      setListData(res);
    } catch (err) {
      setListError(
        err instanceof ApiClientError
          ? `${err.errorCode}: ${err.message}`
          : common.errorDescription,
      );
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    apiClient,
    branchFilter,
    canRead,
    common.errorDescription,
    effectiveStatus,
    page,
    registeredFrom,
    registeredTo,
    search,
  ]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  async function openDetail(memberId: string) {
    setDetailLoading(true);
    setDetailError(null);
    setPendingLifecycleAction(null);
    setLifecycleFeedback(null);
    setTrainerFeedback(null);
    try {
      const [detail, trainerList] = await Promise.all([
        apiClient.getMemberDetail(memberId),
        canReadTrainers ? apiClient.listTrainers().catch(() => []) : Promise.resolve([]),
      ]);
      setSelectedMember(detail);
      setTrainers(trainerList);
    } catch (err) {
      setDetailError(
        err instanceof ApiClientError
          ? `${err.errorCode}: ${err.message}`
          : common.errorDescription,
      );
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleConfirmLifecycleAction() {
    if (!selectedMember || !pendingLifecycleAction) return;
    if (lifecycleReason.trim().length < 3) {
      setLifecycleFeedback({ type: 'err', message: t.reasonLabel });
      return;
    }
    setLifecycleSubmitting(true);
    setLifecycleFeedback(null);
    try {
      const reason = lifecycleReason.trim();
      if (pendingLifecycleAction === 'SUSPEND') {
        await apiClient.suspendMember(selectedMember.id, reason);
      } else if (pendingLifecycleAction === 'DEACTIVATE') {
        await apiClient.deactivateMember(selectedMember.id, reason);
      } else {
        await apiClient.reactivateMember(selectedMember.id, reason);
      }
      setLifecycleReason('');
      setPendingLifecycleAction(null);
      await openDetail(selectedMember.id);
      await loadMembers();
      setLifecycleFeedback({ type: 'ok', message: t.actionSuccess });
    } catch (err) {
      setLifecycleFeedback({
        type: 'err',
        message:
          err instanceof ApiClientError
            ? `${err.errorCode}: ${err.message}`
            : common.errorDescription,
      });
    } finally {
      setLifecycleSubmitting(false);
    }
  }

  async function handleAssignTrainer(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedMember || !selectedTrainerId) return;
    setTrainerSubmitting(true);
    setTrainerFeedback(null);
    try {
      await apiClient.assignTrainer(selectedMember.id, selectedTrainerId);
      setSelectedTrainerId('');
      await openDetail(selectedMember.id);
      setTrainerFeedback({ type: 'ok', message: t.actionSuccess });
    } catch (err) {
      setTrainerFeedback({
        type: 'err',
        message:
          err instanceof ApiClientError
            ? `${err.errorCode}: ${err.message}`
            : common.errorDescription,
      });
    } finally {
      setTrainerSubmitting(false);
    }
  }

  async function handleRevokeAssignment(assignmentId: string) {
    if (!selectedMember) return;
    setTrainerSubmitting(true);
    setTrainerFeedback(null);
    try {
      await apiClient.revokeTrainerAssignment(selectedMember.id, assignmentId);
      await openDetail(selectedMember.id);
      setTrainerFeedback({ type: 'ok', message: t.actionSuccess });
    } catch (err) {
      setTrainerFeedback({
        type: 'err',
        message:
          err instanceof ApiClientError
            ? `${err.errorCode}: ${err.message}`
            : common.errorDescription,
      });
    } finally {
      setTrainerSubmitting(false);
    }
  }

  function openCreateModal(initialStatus: 'LEAD' | 'REGISTERED' | 'ONBOARDING') {
    setCreateStatus(initialStatus);
    setCreateFullName('');
    setCreatePhone('');
    setCreateEmail('');
    setCreateDob('');
    setCreateGender('');
    setCreateHeightCm('');
    setCreateBranchId('');
    setCreateEmergencyName('');
    setCreateEmergencyPhone('');
    setCreateLocale(locale);
    setCreateError(null);
    setShowCreateForm(true);
  }

  function openEditModal(member: AdminMemberSummaryDto) {
    setEditingMember(member);
    setEditFullName(member.fullName);
    setEditDob(member.dob ?? '');
    setEditGender(member.gender ?? '');
    setEditHeightCm(member.heightCm !== null ? String(member.heightCm) : '');
    setEditBranchId(member.branchId ?? '');
    setEditEmergencyName(member.emergencyContactName ?? '');
    setEditEmergencyPhone(member.emergencyContactPhone ?? '');
    setEditError(null);
  }

  async function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault();
    setCreateError(null);
    if (createStatus !== 'LEAD' && !createDob) {
      setCreateError('Date of birth is required for member registration and onboarding.');
      return;
    }

    setCreateSubmitting(true);
    try {
      await apiClient.createMember({
        fullName: createFullName.trim(),
        phone: createPhone.trim(),
        email: createEmail.trim() || undefined,
        preferredLocale: createLocale,
        status: createStatus,
        dob: createDob || undefined,
        gender: createGender.trim() || undefined,
        heightCm: createHeightCm.trim() ? Number(createHeightCm) : undefined,
        branchId: createBranchId.trim() || undefined,
        emergencyContactName: createEmergencyName.trim() || undefined,
        emergencyContactPhone: createEmergencyPhone.trim() || undefined,
      });
      setShowCreateForm(false);
      setPage(1);
      await loadMembers();
    } catch (err) {
      setCreateError(
        err instanceof ApiClientError
          ? `${err.errorCode}: ${err.message}`
          : common.errorDescription,
      );
    } finally {
      setCreateSubmitting(false);
    }
  }

  async function handleEditSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!editingMember) return;
    setEditError(null);
    setEditSubmitting(true);
    try {
      const updated = await apiClient.updateMember(editingMember.id, {
        fullName: editFullName.trim() || undefined,
        dob: editDob || undefined,
        gender: editGender.trim() ? editGender.trim() : null,
        heightCm: editHeightCm.trim() ? Number(editHeightCm) : null,
        branchId: editBranchId.trim() ? editBranchId.trim() : null,
        emergencyContactName: editEmergencyName.trim() ? editEmergencyName.trim() : null,
        emergencyContactPhone: editEmergencyPhone.trim() ? editEmergencyPhone.trim() : null,
      });
      setEditingMember(null);
      if (selectedMember?.id === updated.id) {
        await openDetail(updated.id);
      }
      await loadMembers();
    } catch (err) {
      setEditError(
        err instanceof ApiClientError
          ? `${err.errorCode}: ${err.message}`
          : common.errorDescription,
      );
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleMoveToOnboarding(member: AdminMemberSummaryDto) {
    setListError(null);
    try {
      await apiClient.updateMember(member.id, { status: 'ONBOARDING' });
      if (selectedMember?.id === member.id) {
        await openDetail(member.id);
      }
      await loadMembers();
    } catch (err) {
      if (err instanceof ApiClientError && err.errorCode === 'DOB_REQUIRED_FOR_ONBOARDING') {
        openEditModal(member);
        setEditError(err.message);
        return;
      }
      setListError(
        err instanceof ApiClientError
          ? `${err.errorCode}: ${err.message}`
          : common.errorDescription,
      );
    }
  }

  if (!accessToken || !canRead) {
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
    <div className="space-y-4">
      <SurfaceCard title={t.title} subtitle={t.subtitle}>
        <div className="space-y-4">
          {/* Tabs + Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setTab('all');
                  setPage(1);
                }}
                className={`rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-semibold transition ${
                  tab === 'all'
                    ? 'bg-[var(--brand-primary)] text-black'
                    : 'border border-[var(--border-default)] text-[var(--text-secondary)]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  {t.allMembersTab}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('leads');
                  setPage(1);
                }}
                className={`rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-semibold transition ${
                  tab === 'leads'
                    ? 'bg-[var(--brand-primary)] text-black'
                    : 'border border-[var(--border-default)] text-[var(--text-secondary)]'
                }`}
              >
                {t.leadsTab}
              </button>
            </div>

            {canWrite ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openCreateModal('LEAD')}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.addLeadBtn}
                </button>
                <button
                  type="button"
                  onClick={() => openCreateModal('REGISTERED')}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3 py-1.5 text-xs font-semibold text-black"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.addMemberBtn}
                </button>
              </div>
            ) : null}
          </div>

          {/* Search & Filters */}
          <div className="grid gap-3 md:grid-cols-5">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={t.searchPlaceholder}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] py-2 pr-3 pl-9 text-xs text-[var(--text-primary)]"
              />
            </div>

            {tab === 'all' ? (
              <select
                aria-label={t.statusFilterLabel}
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as MemberAccountStatus | '');
                  setPage(1);
                }}
                className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                <option value="">{t.allStatuses}</option>
                {ALL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {formatStatusLabel(st, t)}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex items-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                {t.statusFilterLabel}: {t.statusLEAD}
              </div>
            )}

            <input
              type="date"
              aria-label={t.registeredFromLabel}
              value={registeredFrom}
              onChange={(e) => {
                setRegisteredFrom(e.target.value);
                setPage(1);
              }}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
            <input
              type="date"
              aria-label={t.registeredToLabel}
              value={registeredTo}
              onChange={(e) => {
                setRegisteredTo(e.target.value);
                setPage(1);
              }}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {knownBranches.length > 0 ? (
                <select
                  aria-label={t.branchFilterLabel}
                  value={branchFilter}
                  onChange={(e) => {
                    setBranchFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="">{t.allBranches}</option>
                  {knownBranches.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : null}
              {(search || statusFilter || branchFilter || registeredFrom || registeredTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('');
                    setBranchFilter('');
                    setRegisteredFrom('');
                    setRegisteredTo('');
                    setPage(1);
                  }}
                  className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {t.clearFilters}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadMembers()}
              className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-default)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {common.retry}
            </button>
          </div>

          {/* Error state */}
          {listError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300"
            >
              {listError}
            </div>
          ) : null}

          {/* Loading / Empty / Table */}
          {loading && !listData ? (
            <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
              {common.loading}
            </p>
          ) : !listData || listData.items.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] p-6 text-center">
              <p className="text-sm font-semibold">{t.noMembersTitle}</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.noMembersDescription}</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-default)] text-[var(--text-secondary)]">
                      <th className="px-3 py-2">{t.colMemberCode}</th>
                      <th className="px-3 py-2">{t.colFullName}</th>
                      <th className="px-3 py-2">{t.colPhone}</th>
                      <th className="px-3 py-2">{t.colStatus}</th>
                      <th className="px-3 py-2">{t.colBranch}</th>
                      <th className="px-3 py-2">{t.colRegistered}</th>
                      <th className="px-3 py-2 text-right">{t.colActions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listData.items.map((member) => (
                      <tr
                        key={member.id}
                        className="border-b border-[var(--border-default)]/60 hover:bg-[var(--bg-surface-elevated)]/60"
                      >
                        <td className="px-3 py-2.5 font-mono font-semibold">{member.memberCode}</td>
                        <td className="px-3 py-2.5 font-medium">{member.fullName}</td>
                        <td className="px-3 py-2.5 font-mono">{member.phone}</td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE_CLASS[member.status]}`}
                          >
                            {formatStatusLabel(member.status, t)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                          {member.branchName ?? '—'}
                        </td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                          {member.createdAt.slice(0, 10)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openDetail(member.id)}
                              className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2 py-1 text-[11px] hover:bg-[var(--bg-surface-elevated)]"
                            >
                              <Eye className="h-3 w-3" />
                              {t.viewDetails}
                            </button>
                            {canWrite ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(member)}
                                  className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2 py-1 text-[11px] hover:bg-[var(--bg-surface-elevated)]"
                                >
                                  <Pencil className="h-3 w-3" />
                                  {t.editProfile}
                                </button>
                                {(member.status === 'LEAD' || member.status === 'REGISTERED') && (
                                  <button
                                    type="button"
                                    onClick={() => void handleMoveToOnboarding(member)}
                                    className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25"
                                  >
                                    <UserCheck className="h-3 w-3" />
                                    {t.convertToOnboarding}
                                  </button>
                                )}
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-[var(--text-secondary)]">
                <span>
                  {t.totalLabel}: {listData.pagination.total} · {t.pageOf}{' '}
                  {listData.pagination.page} / {Math.max(1, listData.pagination.totalPages)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-[var(--border-default)] px-3 py-1 disabled:opacity-40"
                  >
                    {t.prevPage}
                  </button>
                  <button
                    type="button"
                    disabled={page >= listData.pagination.totalPages || loading}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-[var(--border-default)] px-3 py-1 disabled:opacity-40"
                  >
                    {t.nextPage}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </SurfaceCard>

      {/* Create Member / Lead Form */}
      {showCreateForm ? (
        <SurfaceCard title={t.createTitle}>
          <form onSubmit={(e) => void handleCreateSubmit(e)} className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.initialStatusLabel}
              </label>
              <select
                value={createStatus}
                onChange={(e) =>
                  setCreateStatus(e.target.value as 'LEAD' | 'REGISTERED' | 'ONBOARDING')
                }
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              >
                <option value="LEAD">{t.statusLEAD}</option>
                <option value="REGISTERED">{t.statusREGISTERED}</option>
                <option value="ONBOARDING">{t.statusONBOARDING}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.fullNameLabel}
              </label>
              <input
                required
                minLength={2}
                value={createFullName}
                onChange={(e) => setCreateFullName(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.phoneLabel}
              </label>
              <input
                required
                placeholder="+919876543210"
                value={createPhone}
                onChange={(e) => setCreatePhone(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.emailLabel}
              </label>
              <input
                type="email"
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.dobLabel}
              </label>
              <input
                type="date"
                required={createStatus !== 'LEAD'}
                value={createDob}
                onChange={(e) => setCreateDob(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.preferredLocaleLabel}
              </label>
              <select
                value={createLocale}
                onChange={(e) => setCreateLocale(e.target.value as Locale)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              >
                <option value="en">English (en)</option>
                <option value="te">తెలుగు (te)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.genderLabel}
              </label>
              <input
                value={createGender}
                onChange={(e) => setCreateGender(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.heightCmLabel}
              </label>
              <input
                type="number"
                min={50}
                max={260}
                value={createHeightCm}
                onChange={(e) => setCreateHeightCm(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.branchIdLabel}
              </label>
              <input
                value={createBranchId}
                onChange={(e) => setCreateBranchId(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.emergencyContactNameLabel}
              </label>
              <input
                value={createEmergencyName}
                onChange={(e) => setCreateEmergencyName(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.emergencyContactPhoneLabel}
              </label>
              <input
                placeholder="+919876543211"
                value={createEmergencyPhone}
                onChange={(e) => setCreateEmergencyPhone(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>

            {createError ? (
              <div
                role="alert"
                className="rounded border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300 md:col-span-2"
              >
                {createError}
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 md:col-span-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="rounded border border-[var(--border-default)] px-3 py-1.5 text-xs"
              >
                {t.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={createSubmitting}
                className="rounded bg-[var(--brand-primary)] px-4 py-1.5 text-xs font-semibold text-black disabled:opacity-50"
              >
                {createSubmitting ? t.savingBtn : t.saveBtn}
              </button>
            </div>
          </form>
        </SurfaceCard>
      ) : null}

      {/* Edit Profile Form */}
      {editingMember ? (
        <SurfaceCard
          title={`${t.editTitle} — ${editingMember.memberCode}`}
          subtitle={editingMember.phone}
        >
          <form onSubmit={(e) => void handleEditSubmit(e)} className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.fullNameLabel}
              </label>
              <input
                required
                minLength={2}
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.dobLabel}
              </label>
              <input
                type="date"
                value={editDob}
                onChange={(e) => setEditDob(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.genderLabel}
              </label>
              <input
                value={editGender}
                onChange={(e) => setEditGender(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.heightCmLabel}
              </label>
              <input
                type="number"
                min={50}
                max={260}
                value={editHeightCm}
                onChange={(e) => setEditHeightCm(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.branchIdLabel}
              </label>
              <input
                value={editBranchId}
                onChange={(e) => setEditBranchId(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.emergencyContactNameLabel}
              </label>
              <input
                value={editEmergencyName}
                onChange={(e) => setEditEmergencyName(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                {t.emergencyContactPhoneLabel}
              </label>
              <input
                value={editEmergencyPhone}
                onChange={(e) => setEditEmergencyPhone(e.target.value)}
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs"
              />
            </div>

            {editError ? (
              <div
                role="alert"
                className="rounded border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300 md:col-span-2"
              >
                {editError}
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 md:col-span-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="rounded border border-[var(--border-default)] px-3 py-1.5 text-xs"
              >
                {t.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={editSubmitting}
                className="rounded bg-[var(--brand-primary)] px-4 py-1.5 text-xs font-semibold text-black disabled:opacity-50"
              >
                {editSubmitting ? t.savingBtn : t.saveBtn}
              </button>
            </div>
          </form>
        </SurfaceCard>
      ) : null}

      {/* Member Detail & Registration History */}
      {detailLoading ? (
        <SurfaceCard title={t.detailTitle}>
          <p className="text-xs text-[var(--text-secondary)]">{common.loading}</p>
        </SurfaceCard>
      ) : detailError ? (
        <SurfaceCard title={t.detailTitle}>
          <p className="text-xs text-rose-300">{detailError}</p>
        </SurfaceCard>
      ) : selectedMember ? (
        <SurfaceCard title={t.detailTitle} subtitle={selectedMember.memberCode}>
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              <div>
                <span className="text-[var(--text-secondary)]">{t.colFullName}:</span>{' '}
                <span className="font-semibold">{selectedMember.fullName}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">{t.colPhone}:</span>{' '}
                <span className="font-mono">{selectedMember.phone}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">{t.colStatus}:</span>{' '}
                <span
                  className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE_CLASS[selectedMember.status]}`}
                >
                  {formatStatusLabel(selectedMember.status, t)}
                </span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">{t.dobLabel}:</span>{' '}
                <span>{selectedMember.dob ?? '—'}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">{t.colBranch}:</span>{' '}
                <span>{selectedMember.branchName ?? '—'}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">{t.genderLabel}:</span>{' '}
                <span>{selectedMember.gender ?? '—'}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">{t.heightCmLabel}:</span>{' '}
                <span>{selectedMember.heightCm ?? '—'}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">{t.emergencyContactNameLabel}:</span>{' '}
                <span>{selectedMember.emergencyContactName ?? '—'}</span>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">
                  {t.emergencyContactPhoneLabel}:
                </span>{' '}
                <span>{selectedMember.emergencyContactPhone ?? '—'}</span>
              </div>
            </div>

            {/* Lifecycle Actions */}
            <div className="space-y-3 rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
              <h4 className="font-semibold text-[var(--text-primary)]">{t.lifecycleTitle}</h4>
              {!canSuspend ? (
                <p className="text-[var(--text-secondary)]">{t.lifecyclePermissionDenied}</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[220px] flex-1">
                      <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                        {t.reasonLabel}
                      </label>
                      <input
                        type="text"
                        value={lifecycleReason}
                        onChange={(e) => setLifecycleReason(e.target.value)}
                        placeholder={t.reasonPlaceholder}
                        className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    {(selectedMember.status === 'ACTIVE' ||
                      selectedMember.status === 'ONBOARDING' ||
                      selectedMember.status === 'REGISTERED') && (
                      <button
                        type="button"
                        disabled={lifecycleSubmitting}
                        onClick={() => setPendingLifecycleAction('SUSPEND')}
                        className="rounded border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 font-semibold text-rose-300"
                      >
                        {t.suspendBtn}
                      </button>
                    )}
                    {selectedMember.status !== 'INACTIVE' && selectedMember.status !== 'LEAD' && (
                      <button
                        type="button"
                        disabled={lifecycleSubmitting}
                        onClick={() => setPendingLifecycleAction('DEACTIVATE')}
                        className="rounded border border-zinc-500/40 bg-zinc-500/15 px-3 py-1.5 font-semibold text-zinc-300"
                      >
                        {t.deactivateBtn}
                      </button>
                    )}
                    {(selectedMember.status === 'SUSPENDED' ||
                      selectedMember.status === 'INACTIVE') && (
                      <button
                        type="button"
                        disabled={lifecycleSubmitting}
                        onClick={() => setPendingLifecycleAction('REACTIVATE')}
                        className="rounded border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-semibold text-emerald-300"
                      >
                        {t.reactivateBtn}
                      </button>
                    )}
                  </div>

                  {pendingLifecycleAction ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-2.5">
                      <span className="text-amber-200">
                        {t.confirmLifecyclePrompt} ({pendingLifecycleAction})
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPendingLifecycleAction(null)}
                          className="rounded border border-[var(--border-default)] px-2.5 py-1"
                        >
                          {t.cancelBtn}
                        </button>
                        <button
                          type="button"
                          disabled={lifecycleSubmitting}
                          onClick={() => void handleConfirmLifecycleAction()}
                          className="rounded bg-[var(--brand-primary)] px-3 py-1 font-semibold text-black disabled:opacity-50"
                        >
                          {lifecycleSubmitting ? t.savingBtn : t.confirmBtn}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {lifecycleFeedback ? (
                    <p
                      className={
                        lifecycleFeedback.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'
                      }
                    >
                      {lifecycleFeedback.message}
                    </p>
                  ) : null}
                </>
              )}
            </div>

            {/* Trainer Assignments */}
            <div className="space-y-3 rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
              <h4 className="font-semibold text-[var(--text-primary)]">{t.trainerSectionTitle}</h4>
              {!canAssignTrainer ? (
                <p className="text-[var(--text-secondary)]">{t.trainerPermissionDenied}</p>
              ) : (
                <form
                  onSubmit={(e) => void handleAssignTrainer(e)}
                  className="flex flex-wrap items-end gap-2"
                >
                  <div className="min-w-[220px] flex-1">
                    <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                      {t.selectTrainerLabel}
                    </label>
                    <select
                      value={selectedTrainerId}
                      onChange={(e) => setSelectedTrainerId(e.target.value)}
                      className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    >
                      <option value="">{t.selectTrainerPlaceholder}</option>
                      {trainers.map((tr) => (
                        <option key={tr.id} value={tr.id} disabled={!tr.isAcceptingClients}>
                          {tr.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={!selectedTrainerId || trainerSubmitting}
                    className="rounded bg-[var(--brand-primary)] px-3 py-1.5 font-semibold text-black disabled:opacity-40"
                  >
                    {trainerSubmitting ? t.savingBtn : t.assignTrainerBtn}
                  </button>
                </form>
              )}

              {trainerFeedback ? (
                <p className={trainerFeedback.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'}>
                  {trainerFeedback.message}
                </p>
              ) : null}

              {selectedMember.trainerAssignments.length === 0 ? (
                <p className="text-[var(--text-secondary)]">{t.noAssignments}</p>
              ) : (
                <ul className="space-y-1.5">
                  {selectedMember.trainerAssignments.map((assignment) => (
                    <li
                      key={assignment.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2"
                    >
                      <div>
                        <span className="font-semibold">{assignment.trainerName}</span>{' '}
                        <span
                          className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            assignment.isActive
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-zinc-500/15 text-zinc-400'
                          }`}
                        >
                          {assignment.isActive ? t.activeBadge : t.revokedBadge}
                        </span>
                        <span className="ml-2 text-[var(--text-secondary)]">
                          {assignment.assignedAt.slice(0, 10)}
                          {assignment.unassignedAt
                            ? ` → ${assignment.unassignedAt.slice(0, 10)}`
                            : ''}
                        </span>
                      </div>
                      {assignment.isActive && canAssignTrainer ? (
                        <button
                          type="button"
                          disabled={trainerSubmitting}
                          onClick={() => void handleRevokeAssignment(assignment.id)}
                          className="rounded border border-rose-500/40 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                        >
                          {t.revokeTrainerBtn}
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                {t.historyTitle}
              </h4>
              {selectedMember.registrationHistory.length === 0 ? (
                <p className="text-[var(--text-secondary)]">{t.noHistory}</p>
              ) : (
                <ul className="space-y-1.5">
                  {selectedMember.registrationHistory.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                    >
                      <span className="font-mono font-semibold">{item.action}</span>
                      <span className="text-[var(--text-secondary)]">
                        {item.createdAt.slice(0, 19).replace('T', ' ')} UTC
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                className="rounded border border-[var(--border-default)] px-3 py-1.5 text-xs"
              >
                {t.closeBtn}
              </button>
            </div>
          </div>
        </SurfaceCard>
      ) : null}
    </div>
  );
}
