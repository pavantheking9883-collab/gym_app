import { ROLE_PERMISSION_MATRIX, type PermissionKey, type RoleCode } from '@gym/types';

export type WorkspaceKey = 'member' | 'trainer' | 'staff' | 'admin' | 'owner';

export interface WorkspaceNavItem {
  key: string;
  href: string;
  requiredPermission?: PermissionKey;
  displayLabel?: string;
  labelKey:
    | 'navHome'
    | 'navWorkout'
    | 'navNutrition'
    | 'navTrackers'
    | 'navProfile'
    | 'navDashboard'
    | 'navAssignedMembers'
    | 'navMembers'
    | 'navAttendance'
    | 'navStaff'
    | 'navFinancials'
    | 'navSettings'
    | 'navExercises';
}

export function resolveWorkspaceRouteForRoles(roles: readonly RoleCode[]): string | null {
  if (roles.includes('GYM_OWNER')) return '/app/owner';
  if (roles.includes('GYM_ADMIN')) return '/app/admin';
  if (roles.includes('STAFF')) return '/app/staff';
  if (roles.includes('TRAINER')) return '/app/trainer';
  if (roles.includes('MEMBER')) return '/app/member';
  // SUPER_ADMIN is platform-level and must not automatically receive a gym-level owner workspace
  return null;
}

export function isRoleAuthorizedForWorkspace(
  roles: readonly RoleCode[],
  workspace: WorkspaceKey,
): boolean {
  const requiredRoleMap: Record<WorkspaceKey, RoleCode> = {
    member: 'MEMBER',
    trainer: 'TRAINER',
    staff: 'STAFF',
    admin: 'GYM_ADMIN',
    owner: 'GYM_OWNER',
  };
  return roles.includes(requiredRoleMap[workspace]);
}

const WORKSPACE_NAV_ITEMS: Record<WorkspaceKey, WorkspaceNavItem[]> = {
  member: [
    { key: 'home', href: '/app/member', labelKey: 'navHome', displayLabel: 'Home' },
    {
      key: 'membership',
      href: '/app/member/membership',
      requiredPermission: 'membership:read_self',
      labelKey: 'navMembers',
      displayLabel: 'Membership',
    },
    {
      key: 'attendance',
      href: '/app/member/attendance',
      requiredPermission: 'attendance:read_self',
      labelKey: 'navAttendance',
      displayLabel: 'Attendance',
    },
    {
      key: 'payments',
      href: '/app/member/payments',
      requiredPermission: 'payment:read_self',
      labelKey: 'navFinancials',
      displayLabel: 'Payments',
    },
    {
      key: 'workout',
      href: '/app/member/workout',
      requiredPermission: 'workout:read_self',
      labelKey: 'navWorkout',
    },
    {
      key: 'nutrition',
      href: '/app/member/nutrition',
      requiredPermission: 'nutrition:read_self',
      labelKey: 'navNutrition',
    },
    {
      key: 'trackers',
      href: '/app/member/trackers',
      requiredPermission: 'attendance:read_self',
      labelKey: 'navTrackers',
    },
    { key: 'profile', href: '/app/member/profile', labelKey: 'navProfile' },
  ],
  trainer: [
    { key: 'dashboard', href: '/app/trainer', labelKey: 'navDashboard' },
    {
      key: 'members',
      href: '/app/trainer#members',
      requiredPermission: 'member:read_assigned',
      labelKey: 'navAssignedMembers',
    },
    {
      key: 'exercises',
      href: '/app/trainer/exercises',
      requiredPermission: 'workout:read',
      labelKey: 'navExercises',
    },
    {
      key: 'workout',
      href: '/app/trainer/exercises',
      requiredPermission: 'workout:assign',
      labelKey: 'navWorkout',
    },
    {
      key: 'nutrition',
      href: '/app/trainer#nutrition',
      requiredPermission: 'nutrition:assign',
      labelKey: 'navNutrition',
    },
  ],
  staff: [
    { key: 'dashboard', href: '/app/staff', labelKey: 'navDashboard' },
    {
      key: 'members',
      href: '/app/staff#members',
      requiredPermission: 'member:read',
      labelKey: 'navMembers',
    },
    {
      key: 'attendance',
      href: '/app/staff/attendance',
      requiredPermission: 'attendance:checkin_assist',
      labelKey: 'navAttendance',
    },
  ],
  admin: [
    { key: 'dashboard', href: '/app/admin', labelKey: 'navDashboard' },
    {
      key: 'memberships',
      href: '/app/admin/memberships',
      requiredPermission: 'membership:read',
      labelKey: 'navMembers',
    },
    {
      key: 'attendance',
      href: '/app/admin/attendance',
      requiredPermission: 'attendance:read',
      labelKey: 'navAttendance',
    },
    {
      key: 'payments',
      href: '/app/admin/payments',
      requiredPermission: 'payment:verify',
      labelKey: 'navFinancials',
    },
    {
      key: 'staff',
      href: '/app/admin#trainers',
      requiredPermission: 'trainer:read',
      labelKey: 'navStaff',
    },
  ],
  owner: [
    { key: 'dashboard', href: '/app/owner', labelKey: 'navDashboard' },
    {
      key: 'memberships',
      href: '/app/owner/memberships',
      requiredPermission: 'membership:read',
      labelKey: 'navMembers',
    },
    {
      key: 'attendance',
      href: '/app/owner/attendance',
      requiredPermission: 'attendance:read',
      labelKey: 'navAttendance',
    },
    {
      key: 'staff',
      href: '/app/owner#staff',
      requiredPermission: 'staff:manage',
      labelKey: 'navStaff',
    },
    {
      key: 'financials',
      href: '/app/owner/payments',
      requiredPermission: 'report:read_financial',
      labelKey: 'navFinancials',
    },
    {
      key: 'settings',
      href: '/app/owner#settings',
      requiredPermission: 'gym:settings_write',
      labelKey: 'navSettings',
    },
  ],
};

export function getPermittedNavItems(
  workspace: WorkspaceKey,
  permissions: readonly PermissionKey[],
): WorkspaceNavItem[] {
  const permSet = new Set(permissions);
  return WORKSPACE_NAV_ITEMS[workspace].filter(
    (item) => !item.requiredPermission || permSet.has(item.requiredPermission),
  );
}

export function deriveFallbackPermissions(roles: readonly RoleCode[]): PermissionKey[] {
  const out = new Set<PermissionKey>();
  for (const role of roles) {
    for (const perm of ROLE_PERMISSION_MATRIX[role] ?? []) {
      out.add(perm);
    }
  }
  return Array.from(out);
}

export function isAdultDobKolkata(dobIso: string, now: Date = new Date()): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobIso.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [ty, tm, td] = formatted.split('-').map(Number);
  if (!ty || !tm || !td) return false;
  let age = ty - year;
  if (tm < month || (tm === month && td < day)) {
    age -= 1;
  }
  return age >= 18;
}

const PUBLIC_UNAUTHENTICATED_ROUTES = new Set(['/', '/login', '/register']);

export function isPublicUnauthenticatedRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return PUBLIC_UNAUTHENTICATED_ROUTES.has(pathname);
}

const LEGACY_MEMBER_TAB_ROUTES: Record<string, string> = {
  home: '/app/member',
  workout: '/app/member/workout',
  nutrition: '/app/member/nutrition',
  trackers: '/app/member/trackers',
  profile: '/app/member/profile',
};

export function resolveLegacyMemberTabRedirect(
  tabParam: string | null | undefined,
  searchParams?: URLSearchParams,
): string | null {
  if (!tabParam) return null;
  const normalized = tabParam.trim().toLowerCase();
  const targetBase = LEGACY_MEMBER_TAB_ROUTES[normalized];
  if (!targetBase) return null;

  if (!searchParams) return targetBase;
  const nextParams = new URLSearchParams(searchParams.toString());
  nextParams.delete('tab');
  const qs = nextParams.toString();
  return qs ? `${targetBase}?${qs}` : targetBase;
}

export function isNavItemActive(pathname: string | null | undefined, itemHref: string): boolean {
  if (!pathname) return false;
  const cleanHref = itemHref.split('#')[0]?.split('?')[0] ?? itemHref;
  if (cleanHref === '/app/member') {
    return pathname === '/app/member';
  }
  return pathname === cleanHref || pathname.startsWith(`${cleanHref}/`);
}
