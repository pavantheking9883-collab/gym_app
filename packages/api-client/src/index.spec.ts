import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, GymApiClient } from './index.js';

describe('@gym/api-client', () => {
  it('injects Accept-Language and Authorization headers', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { status: 'ok', service: 'api', timestamp: '2026-01-01T00:00:00Z' },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const client = new GymApiClient({
      baseUrl: 'http://localhost:4000',
      getLocale: () => 'te',
      getAccessToken: () => 'test-token',
    });

    const res = await client.getHealth();
    expect(res.data.status).toBe('ok');

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Headers;
    expect(headers.get('Accept-Language')).toBe('te');
    expect(headers.get('Authorization')).toBe('Bearer test-token');
    vi.unstubAllGlobals();
  });

  it('throws ApiClientError on non-ok JSON responses', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({
        statusCode: 400,
        errorCode: 'VALIDATION_ERROR',
        message: 'Invalid input',
        requestId: 'req-123',
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const client = new GymApiClient({ baseUrl: 'http://localhost:4000' });
    await expect(client.getHealth()).rejects.toBeInstanceOf(ApiClientError);
    vi.unstubAllGlobals();
  });
});
