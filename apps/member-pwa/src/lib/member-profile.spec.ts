import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, GymApiClient } from '@gym/api-client';
import type { SafeMemberProfileDto } from '@gym/types';
import { getMemberCopy } from '../data/member-preview-data';
import {
  PROTECTED_MEMBER_PROFILE_FIELDS,
  buildValidatedProfileUpdatePayload,
  classifyMemberProfileApiError,
  toMemberProfileFormValues,
} from './member-profile';

const SAMPLE_PROFILE: SafeMemberProfileDto = {
  id: '01950000-0000-7000-8000-000000000001',
  gymId: '01950000-0000-7000-8000-000000000010',
  branchId: null,
  userId: '01950000-0000-7000-8000-000000000020',
  memberCode: 'TFC-0001',
  fullName: 'Ravi Kumar',
  status: 'ACTIVE',
  dob: '1995-05-14',
  gender: 'Male',
  heightCm: 175,
  emergencyContactName: 'Lakshmi Devi',
  emergencyContactPhone: '+919876543210',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('P2-C Member Profile Integration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads and updates member profile via GymApiClient using /api/v1/members/me', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/members/me') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ data: SAMPLE_PROFILE }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/v1/members/me') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            data: {
              ...SAMPLE_PROFILE,
              ...body,
              updatedAt: '2026-12-19T10:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ message: 'Unexpected' }), { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new GymApiClient({
      baseUrl: 'http://localhost:4000',
      getLocale: () => 'te',
      getAccessToken: () => 'mem-jwt-token',
    });

    const loaded = await client.getMyProfile();
    expect(loaded.memberCode).toBe('TFC-0001');
    expect(loaded.status).toBe('ACTIVE');

    const updated = await client.updateMyProfile({ heightCm: 176.5 });
    expect(updated.heightCm).toBe(176.5);
    expect(updated.updatedAt).toBe('2026-12-19T10:00:00.000Z');

    const [, firstInit] = fetchMock.mock.calls[0]!;
    const headers = firstInit?.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer mem-jwt-token');
    expect(headers.get('Accept-Language')).toBe('te');
    expect(firstInit?.credentials).toBe('include');
  });

  it('builds minimal diff payloads and never includes protected server-controlled fields', () => {
    const form = toMemberProfileFormValues(SAMPLE_PROFILE);
    expect(buildValidatedProfileUpdatePayload(SAMPLE_PROFILE, form)).toEqual({
      ok: false,
      errorKey: 'noChanges',
    });

    const edited = {
      ...form,
      fullName: '  Ravi Kumar V  ',
      heightCm: '177.25',
      gender: '',
    };
    const res = buildValidatedProfileUpdatePayload(SAMPLE_PROFILE, edited);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload).toEqual({
        fullName: 'Ravi Kumar V',
        heightCm: 177.25,
        gender: null,
      });
      for (const protectedKey of PROTECTED_MEMBER_PROFILE_FIELDS) {
        expect(Object.prototype.hasOwnProperty.call(res.payload, protectedKey)).toBe(false);
      }
    }
  });

  it('validates editable fields strictly against memberSelfProfileUpdateSchema rules', () => {
    const base = toMemberProfileFormValues(SAMPLE_PROFILE);

    expect(buildValidatedProfileUpdatePayload(SAMPLE_PROFILE, { ...base, fullName: 'A' })).toEqual({
      ok: false,
      errorKey: 'invalidFullName',
    });

    expect(
      buildValidatedProfileUpdatePayload(SAMPLE_PROFILE, { ...base, dob: '2015-01-01' }),
    ).toEqual({
      ok: false,
      errorKey: 'underageDob',
    });

    expect(buildValidatedProfileUpdatePayload(SAMPLE_PROFILE, { ...base, heightCm: '40' })).toEqual(
      {
        ok: false,
        errorKey: 'invalidHeightCm',
      },
    );

    expect(
      buildValidatedProfileUpdatePayload(SAMPLE_PROFILE, {
        ...base,
        emergencyContactPhone: '9876543210',
      }),
    ).toEqual({
      ok: false,
      errorKey: 'invalidEmergencyPhone',
    });
  });

  it('classifies 401, 404, 403, 400, 500, and network errors accurately', () => {
    expect(
      classifyMemberProfileApiError(new ApiClientError(401, 'UNAUTHORIZED', 'Expired')).kind,
    ).toBe('unauthorized');
    expect(
      classifyMemberProfileApiError(
        new ApiClientError(404, 'MEMBER_PROFILE_NOT_FOUND', 'Not found'),
      ).kind,
    ).toBe('empty');
    expect(classifyMemberProfileApiError(new ApiClientError(403, 'FORBIDDEN', 'Denied')).kind).toBe(
      'forbidden',
    );
    expect(
      classifyMemberProfileApiError(new ApiClientError(400, 'VALIDATION_ERROR', 'Bad input')).kind,
    ).toBe('server_validation');
    expect(
      classifyMemberProfileApiError(new ApiClientError(500, 'INTERNAL_ERROR', 'Down')).kind,
    ).toBe('server_error');
    expect(classifyMemberProfileApiError(new TypeError('Failed to fetch')).kind).toBe(
      'network_error',
    );
  });

  it('provides complete EN/TE localization and accessible, duplicate-safe form markup', () => {
    const en = getMemberCopy('en');
    const te = getMemberCopy('te');
    expect(Object.keys(te.profileValidationMessages)).toEqual(
      Object.keys(en.profileValidationMessages),
    );
    expect(te.profileSaveBtn).not.toBe(en.profileSaveBtn);
    expect(te.profileSaveSuccess).not.toBe(en.profileSaveSuccess);

    const viewSource = fs.readFileSync(
      path.resolve(__dirname, '../components/MemberProfileView.tsx'),
      'utf8',
    );
    const inputIds = [
      'profile-full-name',
      'profile-dob',
      'profile-gender',
      'profile-height-cm',
      'profile-emergency-name',
      'profile-emergency-phone',
    ];
    for (const id of inputIds) {
      expect(viewSource).toContain(`id="${id}"`);
      expect(viewSource).toContain(`htmlFor="${id}"`);
    }
    expect(viewSource).toContain('savingLockRef');
    expect(viewSource).toContain('disabled={saving}');
    expect(viewSource).toContain('handleUnauthorized()');
  });
});
