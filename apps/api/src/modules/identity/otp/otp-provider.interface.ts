import type { Locale, OtpErrorCategory, OtpTemplatePurpose } from '@gym/types';

export const OTP_PROVIDER_TOKEN = Symbol('OTP_PROVIDER');

export interface OtpSendRequest {
  requestId: string;
  challengeId: string;
  gymId: string;
  phoneE164: string;
  templatePurpose: OtpTemplatePurpose;
  templateRef: string;
  code: string;
  ttlSeconds: number;
  locale: Locale;
  timeoutMs?: number;
}

export interface OtpSendResult {
  accepted: boolean;
  providerName: string;
  providerMessageId?: string;
  acceptedAt: Date;
}

export class OtpProviderError extends Error {
  constructor(
    public readonly category: OtpErrorCategory,
    public readonly providerName: string,
    message: string,
  ) {
    super(message);
    this.name = 'OtpProviderError';
  }
}

export interface OtpProvider {
  readonly providerName: string;
  sendOtp(request: OtpSendRequest): Promise<OtpSendResult>;
}
