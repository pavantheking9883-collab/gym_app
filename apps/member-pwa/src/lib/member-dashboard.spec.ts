import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, GymApiClient } from '@gym/api-client';
import type { SafeMemberProfileDto } from '@gym/types';
import { getMemberCopy } from '../data/member-preview-data';
import {
  createDeduplicatedProfileFetcher,
  extractMemberDashboardSummary,
} from './member-dashboard';
import { resolveLegacyMemberTabRedirect } from './unified-auth';

const SAMPLE_MEMBER: SafeMemberProfileDto = {
  id: '01950000-0000-7000-8000-000000000001',
  gymId: '01950000-0000-7000-8000-000000000010',
  branchId: null,
  userId: '01950000-0000-7000-8000-000000000020',
  memberCode: 'TFC-0002',
  fullName: 'Sita Sharma',
  status: 'ONBOARDING',
  dob: '1997-08-20',
  gender: 'Female',
  heightCm: 164,
  emergencyContactName: 'Ramesh Sharma',
  emergencyContactPhone: '+919876543211',
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

describe('P2-B Member Dashboard Integration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads real member identity via GymApiClient and keeps accountStatus separate from membershipStatus', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ data: SAMPLE_MEMBER }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new GymApiClient({
      baseUrl: 'http://localhost:4000',
      getLocale: () => 'en',
      getAccessToken: () => 'member-jwt',
    });

    const loader = createDeduplicatedProfileFetcher(() => client.getMyProfile());
    const outcome = await loader.fetchOnce();

    expect(outcome.status).toBe('loaded');
    if (outcome.status === 'loaded') {
      const summary = extractMemberDashboardSummary(outcome.profile);
      expect(summary).toEqual({
        fullName: 'Sita Sharma',
        memberCode: 'TFC-0002',
        accountStatus: 'ONBOARDING',
        membershipStatus: null,
      });
    }
  });

  it('deduplicates concurrent profile requests and guards stale sequence numbers', async () => {
    let callCount = 0;
    const loader = createDeduplicatedProfileFetcher(async () => {
      callCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 15));
      return SAMPLE_MEMBER;
    });

    const seq1 = loader.nextSeq();
    const seq2 = loader.nextSeq();
    expect(loader.isLatest(seq1)).toBe(false);
    expect(loader.isLatest(seq2)).toBe(true);

    const [a, b] = await Promise.all([loader.fetchOnce(), loader.fetchOnce()]);
    expect(callCount).toBe(1);
    expect(a.status).toBe('loaded');
    expect(b.status).toBe('loaded');
  });

  it('classifies 401 unauthorized, 404 empty, 500 server error, and network errors without fallback data', async () => {
    const unauthLoader = createDeduplicatedProfileFetcher(async () => {
      throw new ApiClientError(401, 'UNAUTHORIZED', 'Expired');
    });
    expect((await unauthLoader.fetchOnce()).status).toBe('unauthorized');

    const emptyLoader = createDeduplicatedProfileFetcher(async () => {
      throw new ApiClientError(404, 'MEMBER_PROFILE_NOT_FOUND', 'Missing');
    });
    expect((await emptyLoader.fetchOnce()).status).toBe('empty');

    const serverErrLoader = createDeduplicatedProfileFetcher(async () => {
      throw new ApiClientError(500, 'INTERNAL_ERROR', 'Server down');
    });
    const serverOutcome = await serverErrLoader.fetchOnce();
    expect(serverOutcome.status).toBe('error');
    if (serverOutcome.status === 'error') {
      expect(serverOutcome.error.kind).toBe('server_error');
    }

    const netErrLoader = createDeduplicatedProfileFetcher(async () => {
      throw new TypeError('Failed to fetch');
    });
    const netOutcome = await netErrLoader.fetchOnce();
    expect(netOutcome.status).toBe('error');
    if (netOutcome.status === 'error') {
      expect(netOutcome.error.kind).toBe('network_error');
    }
  });

  it('provides EN/TE dashboard copy, accessible states, Not yet available sections, and QR query preservation', () => {
    const en = getMemberCopy('en');
    const te = getMemberCopy('te');
    expect(te.dashboardProfileTitle).not.toBe(en.dashboardProfileTitle);
    expect(te.dashboardMemberNameLabel).not.toBe(en.dashboardMemberNameLabel);
    expect(te.dashboardEditProfileLink).not.toBe(en.dashboardEditProfileLink);
    expect(te.dashboardNutritionTitle).not.toBe(en.dashboardNutritionTitle);
    expect(te.dashboardTrackersTitle).not.toBe(en.dashboardTrackersTitle);

    const homeSource = fs.readFileSync(
      path.resolve(__dirname, '../components/MemberHomeView.tsx'),
      'utf8',
    );
    expect(homeSource).toContain('role="status"');
    expect(homeSource).toContain('role="alert"');
    expect(homeSource).toContain('min-h-[88px]');
    expect(homeSource).toContain('handleUnauthorized()');
    expect(homeSource).toContain('copy.notYetAvailable');
    expect(homeSource).toContain('/app/member/workout');
    expect(homeSource).toContain('/app/member/nutrition');
    expect(homeSource).toContain('/app/member/trackers');
    expect(homeSource).toContain('/app/member/profile');

    expect(
      resolveLegacyMemberTabRedirect('home', new URLSearchParams('tab=home&qr=checkin&src=poster')),
    ).toBe('/app/member?qr=checkin&src=poster');
  });
});
