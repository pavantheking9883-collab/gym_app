import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getDictionary } from '@gym/localization';
import { ROLE_PERMISSION_MATRIX } from '@gym/types';
import manifest from '../app/manifest';
import { getMemberCopy } from '../data/member-preview-data';
import {
  getPermittedNavItems,
  isNavItemActive,
  isPublicUnauthenticatedRoute,
  isRoleAuthorizedForWorkspace,
  resolveLegacyMemberTabRedirect,
  resolveWorkspaceRouteForRoles,
} from './unified-auth';

describe('Unified Gym PWA Phase 1 Foundation', () => {
  it('resolves role-based workspace landing routes and blocks SUPER_ADMIN from gym owner workspace', () => {
    expect(resolveWorkspaceRouteForRoles(['MEMBER'])).toBe('/app/member');
    expect(resolveWorkspaceRouteForRoles(['TRAINER'])).toBe('/app/trainer');
    expect(resolveWorkspaceRouteForRoles(['STAFF'])).toBe('/app/staff');
    expect(resolveWorkspaceRouteForRoles(['GYM_ADMIN'])).toBe('/app/admin');
    expect(resolveWorkspaceRouteForRoles(['GYM_OWNER'])).toBe('/app/owner');
    expect(resolveWorkspaceRouteForRoles(['SUPER_ADMIN'])).toBeNull();
    expect(resolveWorkspaceRouteForRoles([])).toBeNull();
  });

  it('enforces workspace authorization and rejects cross-role and SUPER_ADMIN access', () => {
    expect(isRoleAuthorizedForWorkspace(['MEMBER'], 'member')).toBe(true);
    expect(isRoleAuthorizedForWorkspace(['MEMBER'], 'admin')).toBe(false);
    expect(isRoleAuthorizedForWorkspace(['TRAINER'], 'trainer')).toBe(true);
    expect(isRoleAuthorizedForWorkspace(['TRAINER'], 'owner')).toBe(false);
    expect(isRoleAuthorizedForWorkspace(['STAFF'], 'staff')).toBe(true);
    expect(isRoleAuthorizedForWorkspace(['GYM_ADMIN'], 'admin')).toBe(true);
    expect(isRoleAuthorizedForWorkspace(['GYM_OWNER'], 'owner')).toBe(true);
    expect(isRoleAuthorizedForWorkspace(['SUPER_ADMIN'], 'owner')).toBe(false);
    expect(isRoleAuthorizedForWorkspace(['SUPER_ADMIN'], 'admin')).toBe(false);
  });

  it('filters workspace navigation items strictly by backend permissions', () => {
    const staffNav = getPermittedNavItems('staff', ROLE_PERMISSION_MATRIX.STAFF);
    expect(staffNav.map((i) => i.key)).toEqual(['dashboard', 'members', 'attendance']);

    const trainerNav = getPermittedNavItems('trainer', ROLE_PERMISSION_MATRIX.TRAINER);
    expect(trainerNav.map((i) => i.key)).toEqual([
      'dashboard',
      'members',
      'exercises',
      'workout',
      'nutrition',
    ]);

    const ownerNav = getPermittedNavItems('owner', ROLE_PERMISSION_MATRIX.GYM_OWNER);
    expect(ownerNav.map((i) => i.key)).toEqual([
      'dashboard',
      'memberships',
      'attendance',
      'staff',
      'financials',
      'settings',
    ]);

    const restrictedOwnerNav = getPermittedNavItems('owner', ['membership:read']);
    expect(restrictedOwnerNav.map((i) => i.key)).toEqual(['dashboard', 'memberships']);
  });

  it('provides English and Telugu translations with explicit placeholder labels for public homepage', () => {
    const en = getDictionary('en').unifiedPwa;
    const te = getDictionary('te').unifiedPwa;

    expect(en.sectionFacilitiesBody).toContain('[PLACEHOLDER]');
    expect(en.sectionPlansBody).toContain('[PLACEHOLDER]');
    expect(te.loginBtn).not.toBe(en.loginBtn);
    expect(te.registerBtn).not.toBe(en.registerBtn);
    expect(te.sectionWorkoutsTitle).not.toBe(en.sectionWorkoutsTitle);
  });

  it('exposes valid PWA manifest and 192x192 / 512x512 PNG icons', () => {
    const m = manifest();
    expect(m.name).toContain('TFC I');
    expect(m.display).toBe('standalone');
    expect(m.icons).toHaveLength(2);

    const publicDir = path.resolve(__dirname, '../../public');
    for (const file of ['icon-192.png', 'icon-512.png']) {
      const buf = fs.readFileSync(path.join(publicDir, file));
      // PNG magic bytes 89 50 4E 47
      expect(buf[0]).toBe(0x89);
      expect(buf[1]).toBe(0x50);
      expect(buf[2]).toBe(0x4e);
      expect(buf[3]).toBe(0x47);
    }
  });

  it('prevents service worker from caching /api/, /auth/, or /app/* routes and clears caches on logout', () => {
    const swPath = path.resolve(__dirname, '../../public/sw.js');
    const swSource = fs.readFileSync(swPath, 'utf8');
    expect(swSource).toContain("url.pathname.startsWith('/api/')");
    expect(swSource).toContain("url.pathname.startsWith('/auth/')");
    expect(swSource).toContain("url.pathname === '/app'");
    expect(swSource).toContain("url.pathname.startsWith('/app/')");
    expect(swSource).toContain('LOGOUT_CLEAR_CACHES');
  });

  it('keeps access tokens in React memory only without localStorage or sessionStorage', () => {
    const authPath = path.resolve(__dirname, '../components/AuthSessionProvider.tsx');
    const authSource = fs.readFileSync(authPath, 'utf8');
    expect(authSource).not.toContain('localStorage');
    expect(authSource).not.toContain('sessionStorage');
    expect(authSource).toContain('/api/v1/auth/refresh');
    expect(authSource).toContain('X-Requested-With');
    expect(authSource).toContain('/api/v1/auth/rbac/me');
    expect(authSource).toContain('/api/v1/auth/logout');
    expect(authSource).toContain('clearPwaCachesOnLogout');
    expect(authSource).toContain('refreshInFlightRef');
    expect(authSource).toContain('isPublicUnauthenticatedRoute');
  });

  it('skips automatic refresh on public unauthenticated routes while preserving /app/* cookie restoration', () => {
    expect(isPublicUnauthenticatedRoute('/')).toBe(true);
    expect(isPublicUnauthenticatedRoute('/login')).toBe(true);
    expect(isPublicUnauthenticatedRoute('/register')).toBe(true);
    expect(isPublicUnauthenticatedRoute('/app')).toBe(false);
    expect(isPublicUnauthenticatedRoute('/app/member')).toBe(false);
    expect(isPublicUnauthenticatedRoute('/app/owner')).toBe(false);
  });

  it('provides valid /favicon.ico and localized mode descriptions on the public homepage', () => {
    const publicDir = path.resolve(__dirname, '../../public');
    const ico = fs.readFileSync(path.join(publicDir, 'favicon.ico'));
    expect(ico.length).toBeGreaterThan(22);
    // ICO magic bytes: 00 00 01 00
    expect(ico[0]).toBe(0x00);
    expect(ico[1]).toBe(0x00);
    expect(ico[2]).toBe(0x01);
    expect(ico[3]).toBe(0x00);

    const homeSource = fs.readFileSync(path.resolve(__dirname, '../app/page.tsx'), 'utf8');
    expect(homeSource).toContain('t.strengthModeBody');
    expect(homeSource).toContain('t.recoveryModeBody');
    expect(homeSource).not.toContain('Progressive compound lifts');
  });

  it('associates every login and registration input with unique id, name, autoComplete, and matching htmlFor', () => {
    const loginSource = fs.readFileSync(path.resolve(__dirname, '../app/login/page.tsx'), 'utf8');
    const registerSource = fs.readFileSync(
      path.resolve(__dirname, '../app/register/page.tsx'),
      'utf8',
    );

    const loginIds = [
      'login-member-gym-id',
      'login-member-phone',
      'login-member-otp',
      'login-staff-gym-slug',
      'login-staff-identifier',
      'login-staff-password',
      'login-staff-totp',
      'login-staff-recovery-code',
    ];
    for (const id of loginIds) {
      expect(loginSource).toContain(`id="${id}"`);
      expect(loginSource).toContain(`htmlFor="${id}"`);
    }

    const registerIds = [
      'register-gym-id',
      'register-phone',
      'register-otp',
      'register-full-name',
      'register-dob',
    ];
    for (const id of registerIds) {
      expect(registerSource).toContain(`id="${id}"`);
      expect(registerSource).toContain(`htmlFor="${id}"`);
    }
    expect(loginSource).toContain('autoComplete="current-password"');
    expect(loginSource).toContain('autoComplete="one-time-code"');
    expect(registerSource).toContain('autoComplete="bday"');
  });

  it('routes member navigation to dedicated /app/member/* routes and resolves legacy ?tab= redirects without loops', () => {
    const memberNav = getPermittedNavItems('member', ROLE_PERMISSION_MATRIX.MEMBER);
    expect(memberNav.map((item) => item.href)).toEqual([
      '/app/member',
      '/app/member/membership',
      '/app/member/attendance',
      '/app/member/payments',
      '/app/member/workout',
      '/app/member/nutrition',
      '/app/member/trackers',
      '/app/member/profile',
    ]);

    expect(resolveLegacyMemberTabRedirect('home')).toBe('/app/member');
    expect(resolveLegacyMemberTabRedirect('workout')).toBe('/app/member/workout');
    expect(resolveLegacyMemberTabRedirect('nutrition')).toBe('/app/member/nutrition');
    expect(resolveLegacyMemberTabRedirect('trackers')).toBe('/app/member/trackers');
    expect(resolveLegacyMemberTabRedirect('profile')).toBe('/app/member/profile');
    expect(
      resolveLegacyMemberTabRedirect('workout', new URLSearchParams('tab=workout&ref=email')),
    ).toBe('/app/member/workout?ref=email');
    expect(resolveLegacyMemberTabRedirect('home', new URLSearchParams('tab=home&src=qr'))).toBe(
      '/app/member?src=qr',
    );
    expect(resolveLegacyMemberTabRedirect(null)).toBeNull();
    expect(resolveLegacyMemberTabRedirect('unknown')).toBeNull();

    expect(isNavItemActive('/app/member', '/app/member')).toBe(true);
    expect(isNavItemActive('/app/member/workout', '/app/member')).toBe(false);
    expect(isNavItemActive('/app/member/workout', '/app/member/workout')).toBe(true);
    expect(isNavItemActive('/app/member/profile', '/app/member/profile')).toBe(true);
  });

  it('removes fictional member/financial/activity records and uses Not yet available states', () => {
    const enCopy = getMemberCopy('en');
    const teCopy = getMemberCopy('te');
    expect(enCopy.notYetAvailable).toBe('Not yet available');
    expect(teCopy.notYetAvailable).toBe('ఇంకా అందుబాటులో లేదు');

    const filesToCheck = [
      '../data/member-preview-data.ts',
      '../components/MemberHomeView.tsx',
      '../components/MemberProfileView.tsx',
      '../components/MemberWorkoutView.tsx',
      '../components/MemberNutritionView.tsx',
      '../components/MemberTrackersView.tsx',
    ];
    const forbiddenStrings = [
      'Arjun Reddy',
      'IP-2041',
      'TFC-2041',
      'Quarterly Strength Pass',
      'RCPT-2026-0142',
      '₹4,500',
      'Coach Vikram',
      '31 Mar 2027',
      'Oats, Whey & Chia Bowl',
      '2,480 kcal',
    ];

    for (const relPath of filesToCheck) {
      const content = fs.readFileSync(path.resolve(__dirname, relPath), 'utf8');
      for (const forbidden of forbiddenStrings) {
        expect(content).not.toContain(forbidden);
      }
    }

    for (const viewFile of [
      '../components/MemberWorkoutView.tsx',
      '../components/MemberNutritionView.tsx',
      '../components/MemberTrackersView.tsx',
    ]) {
      const content = fs.readFileSync(path.resolve(__dirname, viewFile), 'utf8');
      expect(content).toContain('copy.notYetAvailable');
    }

    const appMemberDir = path.resolve(__dirname, '../app/app/member');
    for (const routeFile of [
      'page.tsx',
      'workout/page.tsx',
      'nutrition/page.tsx',
      'trackers/page.tsx',
      'profile/page.tsx',
    ]) {
      expect(fs.existsSync(path.join(appMemberDir, routeFile))).toBe(true);
    }
  });
});
