import type { ApiErrorResponse, ApiResponse, HealthStatus, Locale } from '@gym/types';

export interface ApiClientConfig {
  baseUrl: string;
  getLocale?: () => Locale;
  getAccessToken?: () => string | null;
}

export class ApiClientError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly errorCode: string,
    message: string,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export class GymApiClient {
  constructor(private readonly config: ApiClientConfig) {}

  async request<T>(path: string, init: RequestInit = {}): Promise<ApiResponse<T>> {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('Accept-Language', this.config.getLocale?.() ?? 'en');
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const token = this.config.getAccessToken?.();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const response = await fetch(`${this.config.baseUrl}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });

    if (!response.ok) {
      let errBody: Partial<ApiErrorResponse> = {};
      try {
        errBody = (await response.json()) as Partial<ApiErrorResponse>;
      } catch {
        // Fallback when server does not return JSON
      }
      throw new ApiClientError(
        response.status,
        errBody.errorCode ?? 'HTTP_ERROR',
        errBody.message ?? response.statusText,
        errBody.requestId,
      );
    }

    return (await response.json()) as ApiResponse<T>;
  }

  getHealth(): Promise<ApiResponse<HealthStatus>> {
    return this.request<HealthStatus>('/api/v1/health/live');
  }
}
