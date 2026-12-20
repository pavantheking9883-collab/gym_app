import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import {
  type AuthLevel,
  type PermissionKey,
  ROLE_PERMISSION_MATRIX,
  type RoleCode,
} from '@gym/types';

export type PreviewSurface = 'admin' | 'trainer' | 'member';

export interface RbacMfaPreviewPanelProps {
  surface: PreviewSurface;
  activeSection?: string;
  apiBaseUrl?: string;
  onSessionChange?: (session: {
    accessToken: string | null;
    roles: RoleCode[];
    authLevel: AuthLevel | null;
    permissions: PermissionKey[];
  }) => void;
}

interface LiveSessionState {
  accessToken: string | null;
  userId: string | null;
  gymId: string | null;
  roles: RoleCode[];
  authLevel: AuthLevel | null;
  permissions: PermissionKey[];
  mfaOtpAuthUri: string | null;
}

const SURFACE_DEFAULT_ROLE: Record<PreviewSurface, RoleCode> = {
  admin: 'GYM_OWNER',
  trainer: 'TRAINER',
  member: 'MEMBER',
};

const SURFACE_ROLES: Record<PreviewSurface, RoleCode[]> = {
  admin: ['GYM_OWNER', 'GYM_ADMIN', 'STAFF', 'TRAINER', 'MEMBER'],
  trainer: ['TRAINER', 'STAFF', 'GYM_ADMIN'],
  member: ['MEMBER'],
};

const MFA_MANDATORY_ROLES: ReadonlySet<RoleCode> = new Set<RoleCode>([
  'SUPER_ADMIN',
  'GYM_OWNER',
  'GYM_ADMIN',
  'TRAINER',
  'STAFF',
]);

const SECTION_REQUIRED_PERMISSION: Record<string, PermissionKey | null> = {
  overview: null,
  dashboard: null,
  home: null,
  members: 'member:read',
  trainers: 'trainer:read',
  attendance: 'attendance:read',
  billing: 'payment:verify',
  settings: 'gym:settings_write',
  workouts: 'workout:assign',
  nutrition: 'nutrition:assign',
  schedule: 'trainer:read',
  messages: 'member:read_assigned',
  workout: 'workout:read_self',
  trackers: 'attendance:read_self',
  profile: null,
};

export function RbacMfaPreviewPanel({
  surface,
  activeSection = 'overview',
  apiBaseUrl = 'http://localhost:4000',
  onSessionChange,
}: RbacMfaPreviewPanelProps) {
  const [previewRole, setPreviewRole] = useState<RoleCode>(SURFACE_DEFAULT_ROLE[surface]);
  const [mfaStep, setMfaStep] = useState<
    'LOGIN' | 'MFA_ENROLLMENT_REQUIRED' | 'MFA_PENDING' | 'FULL'
  >('FULL');
  const [denialNotice, setDenialNotice] = useState<{
    status: number;
    code: string;
    message: string;
  } | null>(null);

  // Live API connector state (in-memory only; never persisted to localStorage)
  const [gymSlugInput, setGymSlugInput] = useState('');
  const [identifierInput, setIdentifierInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [totpCodeInput, setTotpCodeInput] = useState('');
  const [targetUserIdInput, setTargetUserIdInput] = useState('');
  const [assignRoleCode, setAssignRoleCode] = useState<RoleCode>('STAFF');
  const [assignReasonInput, setAssignReasonInput] = useState('M2-B5 owner preview role update');
  const [apiStatus, setApiStatus] = useState<string | null>(null);
  const [liveSession, setLiveSession] = useState<LiveSessionState>({
    accessToken: null,
    userId: null,
    gymId: null,
    roles: [],
    authLevel: null,
    permissions: [],
    mfaOtpAuthUri: null,
  });

  const onSessionChangeRef = useRef(onSessionChange);
  onSessionChangeRef.current = onSessionChange;

  useEffect(() => {
    onSessionChangeRef.current?.({
      accessToken: liveSession.accessToken,
      roles: liveSession.roles,
      authLevel: liveSession.authLevel,
      permissions: liveSession.permissions,
    });
  }, [liveSession.accessToken, liveSession.roles, liveSession.authLevel, liveSession.permissions]);

  const activeRole = liveSession.roles[0] ?? previewRole;
  const effectivePermissions = useMemo<readonly PermissionKey[]>(() => {
    if (liveSession.accessToken && liveSession.permissions.length > 0) {
      return liveSession.permissions;
    }
    return ROLE_PERMISSION_MATRIX[activeRole] ?? [];
  }, [activeRole, liveSession.accessToken, liveSession.permissions]);

  const requiresStaffMfa = MFA_MANDATORY_ROLES.has(activeRole);
  const requiredPermForSection = SECTION_REQUIRED_PERMISSION[activeSection] ?? null;
  const hasSectionAccess =
    requiredPermForSection === null || effectivePermissions.includes(requiredPermForSection);
  const canAssignRoles = activeRole === 'GYM_OWNER' || activeRole === 'SUPER_ADMIN';

  async function callApi<T>(
    path: string,
    method: 'GET' | 'POST' | 'DELETE',
    body?: Record<string, unknown>,
  ): Promise<{
    ok: boolean;
    status: number;
    data: T | null;
    errorCode?: string;
    message?: string;
  }> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body) {
      headers['Content-Type'] = 'application/json';
    }
    if (liveSession.accessToken) {
      headers.Authorization = `Bearer ${liveSession.accessToken}`;
    }

    try {
      const response = await fetch(`${apiBaseUrl}${path}`, {
        method,
        headers,
        credentials: 'include',
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = (await response.json().catch(() => null)) as
        (T & { errorCode?: string; message?: string }) | null;
      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          data: null,
          errorCode: json?.errorCode ?? `HTTP_${response.status}`,
          message: json?.message ?? response.statusText,
        };
      }
      return { ok: true, status: response.status, data: json };
    } catch {
      return {
        ok: false,
        status: 0,
        data: null,
        errorCode: 'NETWORK_UNAVAILABLE',
        message: 'API unreachable from browser (check CORS or local API server on :4000).',
      };
    }
  }

  async function handleLiveLogin(e: React.FormEvent) {
    e.preventDefault();
    setDenialNotice(null);
    setApiStatus('Signing in...');
    const res = await callApi<{
      userId: string;
      gymId: string;
      roles: RoleCode[];
      authLevel: AuthLevel;
      accessToken: string;
    }>('/api/v1/auth/login', 'POST', {
      gymSlug: gymSlugInput.trim(),
      identifier: identifierInput.trim(),
      password: passwordInput,
    });
    setPasswordInput('');

    if (!res.ok || !res.data) {
      setApiStatus(`${res.status} ${res.errorCode}: ${res.message}`);
      return;
    }

    setLiveSession({
      accessToken: res.data.accessToken,
      userId: res.data.userId,
      gymId: res.data.gymId,
      roles: res.data.roles,
      authLevel: res.data.authLevel,
      permissions: [],
      mfaOtpAuthUri: null,
    });
    if (res.data.authLevel === 'MFA_ENROLLMENT_REQUIRED') {
      setMfaStep('MFA_ENROLLMENT_REQUIRED');
    } else if (res.data.authLevel === 'MFA_PENDING') {
      setMfaStep('MFA_PENDING');
    } else {
      setMfaStep('FULL');
    }
    setApiStatus(`Authenticated (${res.data.authLevel}) as ${res.data.roles.join(', ')}`);
  }

  async function handleEnrollTotp() {
    setApiStatus('Requesting TOTP enrollment...');
    const res = await callApi<{ otpauthUri: string }>('/api/v1/auth/mfa/enroll', 'POST');
    if (!res.ok || !res.data) {
      setApiStatus(`${res.status} ${res.errorCode}: ${res.message}`);
      return;
    }
    setLiveSession((prev) => ({ ...prev, mfaOtpAuthUri: res.data!.otpauthUri }));
    setApiStatus('TOTP enrollment generated. Scan in authenticator and confirm 6-digit code.');
  }

  async function handleVerifyOrConfirmTotp(mode: 'confirm' | 'verify') {
    setApiStatus(mode === 'confirm' ? 'Confirming TOTP enrollment...' : 'Verifying TOTP...');
    const path = mode === 'confirm' ? '/api/v1/auth/mfa/confirm' : '/api/v1/auth/mfa/verify';
    const res = await callApi<{
      accessToken: string;
      authLevel: AuthLevel;
      roles: RoleCode[];
    }>(path, 'POST', { code: totpCodeInput.trim() });
    setTotpCodeInput('');

    if (!res.ok || !res.data) {
      setApiStatus(`${res.status} ${res.errorCode}: ${res.message}`);
      return;
    }
    setLiveSession((prev) => ({
      ...prev,
      accessToken: res.data!.accessToken,
      authLevel: res.data!.authLevel,
      roles: res.data!.roles,
      mfaOtpAuthUri: null,
    }));
    setMfaStep('FULL');
    setApiStatus(`MFA verified — session upgraded to ${res.data.authLevel}`);
  }

  async function handleFetchMe() {
    setApiStatus('Fetching GET /api/v1/auth/rbac/me...');
    const res = await callApi<{
      userId: string;
      gymId: string;
      roles: RoleCode[];
      permissions: PermissionKey[];
    }>('/api/v1/auth/rbac/me', 'GET');
    if (!res.ok || !res.data) {
      setApiStatus(`${res.status} ${res.errorCode}: ${res.message}`);
      return;
    }
    setLiveSession((prev) => ({
      ...prev,
      roles: res.data!.roles,
      permissions: res.data!.permissions,
    }));
    setApiStatus(
      `Loaded ${res.data.permissions.length} authoritative permissions from PostgreSQL.`,
    );
  }

  async function handleRoleMutation(action: 'assign' | 'revoke') {
    if (!liveSession.accessToken) {
      if (!canAssignRoles) {
        setDenialNotice({
          status: 403,
          code: 'RBAC_ROLE_DENIED',
          message: `403 Forbidden: Role ${activeRole} cannot ${action} roles (requires GYM_OWNER or SUPER_ADMIN).`,
        });
      } else {
        setApiStatus('Sign in with a FULL GYM_OWNER session above to execute live role mutations.');
      }
      return;
    }

    const res = await callApi<{ status: string }>(
      `/api/v1/auth/rbac/users/${targetUserIdInput.trim()}/roles`,
      action === 'assign' ? 'POST' : 'DELETE',
      {
        roleCode: assignRoleCode,
        reason: assignReasonInput.trim(),
      },
    );
    if (!res.ok) {
      setDenialNotice({
        status: res.status,
        code: res.errorCode ?? 'RBAC_DENIED',
        message: `${res.status} ${res.errorCode}: ${res.message}`,
      });
      return;
    }
    setDenialNotice(null);
    setApiStatus(
      `Role ${assignRoleCode} ${action === 'assign' ? 'assigned' : 'revoked'} successfully.`,
    );
  }

  function simulateDeniedFinancialProbe() {
    if (effectivePermissions.includes('payment:verify')) {
      setDenialNotice(null);
      setApiStatus(
        `Role ${activeRole} holds payment:verify. Switch to STAFF, TRAINER, or MEMBER to inspect 403 denial.`,
      );
      return;
    }
    setDenialNotice({
      status: 403,
      code: 'RBAC_PERMISSION_DENIED',
      message: `403 Forbidden: ${activeRole} lacks required permission "payment:verify" or "security:account_status_manage". Audit event recorded.`,
    });
  }

  return (
    <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[var(--brand-primary)]" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              M2-B5 Owner Preview — RBAC, Permissions &amp; Mandatory Staff MFA
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Surface: <span className="font-medium uppercase">{surface}</span> · Section:{' '}
              <span className="font-medium">{activeSection}</span> · In-memory session only (no
              secrets stored)
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {SURFACE_ROLES[surface].map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => {
                setPreviewRole(role);
                setDenialNotice(null);
                setMfaStep(MFA_MANDATORY_ROLES.has(role) ? 'MFA_ENROLLMENT_REQUIRED' : 'FULL');
              }}
              className={`rounded-[var(--radius-md)] border px-2.5 py-1 text-xs font-medium transition ${
                activeRole === role
                  ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)] text-slate-950'
                  : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {role}
            </button>
          ))}
        </div>
      </div>

      {/* Section Access Gate */}
      <div
        className={`flex items-start gap-2.5 rounded-[var(--radius-md)] border p-3 text-xs ${
          hasSectionAccess
            ? 'border-emerald-500/40 bg-emerald-500/10 text-[var(--text-primary)]'
            : 'border-[var(--status-danger)] bg-red-500/10 text-[var(--text-primary)]'
        }`}
      >
        {hasSectionAccess ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
        ) : (
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]" />
        )}
        <div>
          <p className="font-semibold">
            {hasSectionAccess
              ? `Access Allowed for ${activeRole} on "${activeSection}"`
              : `403 Forbidden — Access Denied for ${activeRole} on "${activeSection}"`}
          </p>
          <p className="mt-0.5 text-[var(--text-secondary)]">
            {requiredPermForSection
              ? `Required permission: ${requiredPermForSection}`
              : 'Public/authenticated shell route (no elevated permission required).'}
          </p>
        </div>
      </div>

      {/* Mandatory Staff MFA Flow Preview (DEC-M2-10-B) */}
      <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--brand-primary)]" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Authentication &amp; Mandatory MFA Policy ({activeRole})
            </span>
          </div>
          <span className="rounded-full border border-[var(--border-default)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            {requiresStaffMfa
              ? 'Mandatory TOTP MFA (STAFF/TRAINER/ADMIN/OWNER)'
              : 'Phone + OTP (MEMBER)'}
          </span>
        </div>

        {requiresStaffMfa && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
            {(['MFA_ENROLLMENT_REQUIRED', 'MFA_PENDING', 'FULL'] as const).map((step) => (
              <button
                key={step}
                type="button"
                onClick={() => setMfaStep(step)}
                className={`rounded border px-2 py-1 text-[11px] font-medium ${
                  mfaStep === step
                    ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/15 text-[var(--text-primary)]'
                    : 'border-[var(--border-default)] text-[var(--text-secondary)]'
                }`}
              >
                {step}
              </button>
            ))}
            <span className="text-[var(--text-secondary)]">
              {mfaStep === 'MFA_ENROLLMENT_REQUIRED' &&
                'Restricted token: only /auth/mfa/enroll & /confirm allowed.'}
              {mfaStep === 'MFA_PENDING' &&
                'Restricted token: only /auth/mfa/verify or /recover allowed.'}
              {mfaStep === 'FULL' && 'FULL session issued after TOTP verification.'}
            </span>
          </div>
        )}
      </div>

      {/* Denied Access Probe */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={simulateDeniedFinancialProbe}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--brand-primary)]"
        >
          <Lock className="h-3.5 w-3.5" />
          Test Financial / Admin Guard (403 Check)
        </button>
        {liveSession.accessToken && (
          <button
            type="button"
            onClick={handleFetchMe}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3 py-1.5 text-xs font-semibold text-slate-950"
          >
            Fetch GET /auth/rbac/me
          </button>
        )}
      </div>

      {denialNotice && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger)] bg-red-500/10 p-3 text-xs text-[var(--text-primary)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]" />
          <div>
            <p className="font-semibold">{denialNotice.code}</p>
            <p className="text-[var(--text-secondary)]">{denialNotice.message}</p>
          </div>
        </div>
      )}

      {/* Effective Permissions Matrix */}
      <div>
        <p className="mb-1.5 text-xs font-semibold text-[var(--text-primary)]">
          Authoritative Permissions ({effectivePermissions.length}) — Zero Wildcards
        </p>
        <div className="flex max-h-28 w-full min-w-0 flex-wrap gap-1 overflow-x-hidden overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-default)] p-2">
          {effectivePermissions.map((perm) => (
            <span
              key={perm}
              className="max-w-full break-all rounded bg-slate-500/10 px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
            >
              {perm}
            </span>
          ))}
        </div>
      </div>

      {/* Live API Connector & Admin Role Assignment */}
      <details className="rounded-[var(--radius-md)] border border-[var(--border-default)] p-3 text-xs">
        <summary className="cursor-pointer font-semibold text-[var(--text-primary)]">
          Live API Verification ({apiBaseUrl}) — Staff Login, TOTP MFA &amp; /auth/rbac/me
        </summary>
        <form onSubmit={handleLiveLogin} className="mt-3 grid gap-2 sm:grid-cols-4">
          <input
            type="text"
            aria-label="Gym Slug"
            placeholder="Gym Slug"
            value={gymSlugInput}
            onChange={(e) => setGymSlugInput(e.target.value)}
            className="rounded border border-[var(--border-default)] bg-transparent px-2 py-1.5 text-xs"
            required
          />
          <input
            type="text"
            placeholder="Staff Email or Phone"
            value={identifierInput}
            onChange={(e) => setIdentifierInput(e.target.value)}
            className="rounded border border-[var(--border-default)] bg-transparent px-2 py-1.5 text-xs"
            required
          />
          <input
            type="password"
            placeholder="Password"
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            className="rounded border border-[var(--border-default)] bg-transparent px-2 py-1.5 text-xs"
            required
          />
          <button
            type="submit"
            className="rounded bg-[var(--brand-primary)] px-3 py-1.5 font-semibold text-slate-950"
          >
            POST /auth/login
          </button>
        </form>

        {liveSession.accessToken && liveSession.authLevel !== 'FULL' && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-default)] pt-2">
            {liveSession.authLevel === 'MFA_ENROLLMENT_REQUIRED' && (
              <button
                type="button"
                onClick={handleEnrollTotp}
                className="rounded border border-[var(--border-default)] px-2.5 py-1 font-medium"
              >
                POST /auth/mfa/enroll
              </button>
            )}
            <input
              type="text"
              placeholder="6-digit TOTP"
              value={totpCodeInput}
              onChange={(e) => setTotpCodeInput(e.target.value)}
              className="w-32 rounded border border-[var(--border-default)] bg-transparent px-2 py-1 text-xs"
            />
            <button
              type="button"
              onClick={() =>
                handleVerifyOrConfirmTotp(
                  liveSession.authLevel === 'MFA_ENROLLMENT_REQUIRED' ? 'confirm' : 'verify',
                )
              }
              className="rounded bg-[var(--brand-primary)] px-2.5 py-1 font-semibold text-slate-950"
            >
              {liveSession.authLevel === 'MFA_ENROLLMENT_REQUIRED'
                ? 'POST /auth/mfa/confirm'
                : 'POST /auth/mfa/verify'}
            </button>
            {liveSession.mfaOtpAuthUri && (
              <p className="w-full break-all font-mono text-[10px] text-[var(--text-secondary)]">
                Enrollment URI generated (scan in authenticator app).
              </p>
            )}
          </div>
        )}

        {surface === 'admin' && (
          <div className="mt-3 space-y-2 border-t border-[var(--border-default)] pt-3">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <UserCog className="h-4 w-4 text-[var(--brand-primary)]" />
              <span>Role Assignment (GYM_OWNER / SUPER_ADMIN only)</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-4">
              <input
                type="text"
                placeholder="Target User UUID"
                value={targetUserIdInput}
                onChange={(e) => setTargetUserIdInput(e.target.value)}
                className="rounded border border-[var(--border-default)] bg-transparent px-2 py-1.5 text-xs"
              />
              <select
                value={assignRoleCode}
                onChange={(e) => setAssignRoleCode(e.target.value as RoleCode)}
                className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs"
              >
                <option value="STAFF">STAFF</option>
                <option value="TRAINER">TRAINER</option>
                <option value="GYM_ADMIN">GYM_ADMIN</option>
                <option value="MEMBER">MEMBER</option>
              </select>
              <input
                type="text"
                placeholder="Audit reason"
                value={assignReasonInput}
                onChange={(e) => setAssignReasonInput(e.target.value)}
                className="rounded border border-[var(--border-default)] bg-transparent px-2 py-1.5 text-xs"
              />
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => handleRoleMutation('assign')}
                  className="flex-1 rounded bg-[var(--brand-primary)] px-2 py-1.5 font-semibold text-slate-950"
                >
                  Assign
                </button>
                <button
                  type="button"
                  onClick={() => handleRoleMutation('revoke')}
                  className="flex-1 rounded border border-[var(--border-default)] px-2 py-1.5 font-medium"
                >
                  Revoke
                </button>
              </div>
            </div>
          </div>
        )}

        {apiStatus && <p className="mt-2 text-[11px] text-[var(--text-secondary)]">{apiStatus}</p>}
      </details>
    </div>
  );
}
