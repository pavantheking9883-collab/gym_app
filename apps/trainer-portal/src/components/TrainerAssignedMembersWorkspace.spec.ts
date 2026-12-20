import { afterEach, describe, expect, it, vi } from 'vitest';
import { GymApiClient } from '@gym/api-client';
import { getDictionary } from '@gym/localization';

describe('M2-C4 Trainer Portal & Admin Lifecycle Client Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('provides English and Telugu translations for trainer assigned members and admin lifecycle controls', () => {
    const en = getDictionary('en');
    const te = getDictionary('te');

    expect(en.trainerMembers.title).toBe('My Assigned Members');
    expect(te.trainerMembers.title).not.toBe(en.trainerMembers.title);
    expect(en.adminMembers.suspendBtn).toBe('Suspend');
    expect(te.adminMembers.suspendBtn).not.toBe(en.adminMembers.suspendBtn);
    expect(en.adminMembers.assignTrainerBtn).toBe('Assign Trainer');
    expect(te.adminMembers.assignTrainerBtn).not.toBe(en.adminMembers.assignTrainerBtn);
  });

  it('fetches authenticated trainer assigned members from /api/v1/trainers/me/members', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            assignmentId: '01950000-0000-7000-8000-000000000101',
            memberId: '01950000-0000-7000-8000-000000000201',
            memberCode: 'TFC-0001',
            fullName: 'Active Member One',
            status: 'ACTIVE',
            branchName: 'Main Branch',
            assignedAt: '2026-12-18T00:00:00.000Z',
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new GymApiClient({
      baseUrl: 'http://localhost:4000',
      getLocale: () => 'en',
      getAccessToken: () => 'trainer-token',
    });

    const items = await client.getMyAssignedMembers();
    expect(items).toHaveLength(1);
    expect(items[0]?.memberCode).toBe('TFC-0001');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:4000/api/v1/trainers/me/members');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer trainer-token');
  });
});
