export type StaffMfaStep = 'FULL' | 'MFA_ENROLLMENT_REQUIRED' | 'MFA_PENDING';

export interface MfaEnrollmentPayload {
  otpauthUri: string;
  secretBase32: string;
  recoveryCodes: string[];
}

export interface MfaApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  errorCode?: string;
  message?: string;
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export function resolveStaffLoginNextStep(authLevel: string | undefined): StaffMfaStep {
  if (authLevel === 'FULL') return 'FULL';
  if (authLevel === 'MFA_ENROLLMENT_REQUIRED') return 'MFA_ENROLLMENT_REQUIRED';
  return 'MFA_PENDING';
}

export async function requestMfaEnrollment(
  apiBaseUrl: string,
  restrictedToken: string,
  fetchFn: FetchLike = fetch,
): Promise<MfaApiResult<MfaEnrollmentPayload>> {
  const res = await fetchFn(`${apiBaseUrl}/api/v1/auth/mfa/enroll`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${restrictedToken}`,
    },
    credentials: 'include',
  });

  const json = (await res.json()) as {
    data?: Partial<MfaEnrollmentPayload>;
    errorCode?: string;
    message?: string;
  };

  if (
    !res.ok ||
    !json.data?.otpauthUri ||
    !json.data?.secretBase32 ||
    !Array.isArray(json.data?.recoveryCodes)
  ) {
    return {
      ok: false,
      status: res.status,
      errorCode: json.errorCode,
      message: json.message ?? `MFA enrollment initialization failed (${res.status})`,
    };
  }

  return {
    ok: true,
    status: res.status,
    data: {
      otpauthUri: json.data.otpauthUri,
      secretBase32: json.data.secretBase32,
      recoveryCodes: json.data.recoveryCodes,
    },
  };
}

export async function confirmMfaEnrollment(
  apiBaseUrl: string,
  restrictedToken: string,
  code: string,
  fetchFn: FetchLike = fetch,
): Promise<MfaApiResult<{ accessToken: string }>> {
  const res = await fetchFn(`${apiBaseUrl}/api/v1/auth/mfa/confirm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${restrictedToken}`,
    },
    credentials: 'include',
    body: JSON.stringify({ code: code.trim() }),
  });

  const json = (await res.json()) as {
    data?: { accessToken?: string };
    errorCode?: string;
    message?: string;
  };

  if (!res.ok || !json.data?.accessToken) {
    return {
      ok: false,
      status: res.status,
      errorCode: json.errorCode,
      message: json.message ?? `MFA confirmation failed (${res.status})`,
    };
  }

  return {
    ok: true,
    status: res.status,
    data: { accessToken: json.data.accessToken },
  };
}

export async function verifyPendingMfa(
  apiBaseUrl: string,
  restrictedToken: string,
  code: string,
  fetchFn: FetchLike = fetch,
): Promise<MfaApiResult<{ accessToken: string }>> {
  const res = await fetchFn(`${apiBaseUrl}/api/v1/auth/mfa/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${restrictedToken}`,
    },
    credentials: 'include',
    body: JSON.stringify({ code: code.trim() }),
  });

  const json = (await res.json()) as {
    data?: { accessToken?: string };
    errorCode?: string;
    message?: string;
  };

  if (!res.ok || !json.data?.accessToken) {
    return {
      ok: false,
      status: res.status,
      errorCode: json.errorCode,
      message: json.message ?? `MFA verification failed (${res.status})`,
    };
  }

  return {
    ok: true,
    status: res.status,
    data: { accessToken: json.data.accessToken },
  };
}

export async function recoverPendingMfa(
  apiBaseUrl: string,
  restrictedToken: string,
  recoveryCode: string,
  fetchFn: FetchLike = fetch,
): Promise<MfaApiResult<{ accessToken: string; remainingRecoveryCodes?: number }>> {
  const res = await fetchFn(`${apiBaseUrl}/api/v1/auth/mfa/recover`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${restrictedToken}`,
    },
    credentials: 'include',
    body: JSON.stringify({ recoveryCode: recoveryCode.trim() }),
  });

  const json = (await res.json()) as {
    data?: { accessToken?: string; remainingRecoveryCodes?: number };
    errorCode?: string;
    message?: string;
  };

  if (!res.ok || !json.data?.accessToken) {
    return {
      ok: false,
      status: res.status,
      errorCode: json.errorCode,
      message: json.message ?? `MFA recovery failed (${res.status})`,
    };
  }

  return {
    ok: true,
    status: res.status,
    data: {
      accessToken: json.data.accessToken,
      remainingRecoveryCodes: json.data.remainingRecoveryCodes,
    },
  };
}
