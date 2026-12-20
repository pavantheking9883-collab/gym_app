import { afterEach, describe, expect, it, vi } from 'vitest';
import { GymApiClient } from '@gym/api-client';
import { getDictionary } from '@gym/localization';
import { formatStatusLabel } from './AdminMembersWorkspace';

describe('M2-C3 Admin Members Frontend Integration & Localization', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('provides complete English and Telugu localization labels for member statuses and directory', () => {
    const en = getDictionary('en').adminMembers;
    const te = getDictionary('te').adminMembers;

    expect(formatStatusLabel('LEAD', en)).toBe('Lead');
    expect(formatStatusLabel('ONBOARDING', en)).toBe('Onboarding');
    expect(formatStatusLabel('LEAD', te)).toBe('లీడ్');
    expect(formatStatusLabel('ONBOARDING', te)).toBe('ఆన్‌బోర్డింగ్');
    expect(te.title).not.toBe(en.title);
    expect(te.addMemberBtn).not.toBe(en.addMemberBtn);
  });

  it('sends authenticated tenant-scoped query parameters and unwraps member list from API envelope', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          items: [
            {
              id: '01950000-0000-7000-8000-000000000001',
              gymId: '01950000-0000-7000-8000-000000000010',
              branchId: null,
              branchName: null,
              userId: '01950000-0000-7000-8000-000000000020',
              memberCode: 'TFC-0001',
              fullName: 'Kiran Kumar',
              phone: '+919876543210',
              email: null,
              status: 'LEAD',
              dob: null,
              gender: null,
              heightCm: null,
              emergencyContactName: null,
              emergencyContactPhone: null,
              createdAt: '2026-12-18T00:00:00.000Z',
              updatedAt: '2026-12-18T00:00:00.000Z',
            },
          ],
          pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new GymApiClient({
      baseUrl: 'http://localhost:4000',
      getLocale: () => 'te',
      getAccessToken: () => 'test-access-token',
    });

    const result = await client.listMembers({
      page: 1,
      limit: 10,
      search: 'Kiran',
      status: 'LEAD',
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.memberCode).toBe('TFC-0001');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'http://localhost:4000/api/v1/members?page=1&limit=10&search=Kiran&status=LEAD',
    );
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer test-access-token');
    expect(headers.get('Accept-Language')).toBe('te');
  });
});
