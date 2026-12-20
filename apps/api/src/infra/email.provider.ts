import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EmailDeliveryStatus } from '@gym/types';

export interface OutboundEmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
}

export interface EmailSendResult {
  status: EmailDeliveryStatus;
  error?: string;
}

export interface EmailProvider {
  send(message: OutboundEmailMessage): Promise<EmailSendResult>;
}

export const EMAIL_PROVIDER_TOKEN = Symbol('EMAIL_PROVIDER');

/**
 * Configurable transactional EmailProvider abstraction.
 *
 * - Fails closed to `UNAVAILABLE` when `EMAIL_PROVIDER_API_KEY` or `EMAIL_FROM_ADDRESS`
 *   are not configured (never silently fakes `SENT` and never crashes local dev/test boots).
 * - Never logs message bodies, activation tokens, or provider credentials.
 * - Requires verified sender domain with SPF, DKIM, and DMARC configured at the DNS provider.
 */
@Injectable()
export class ConfigurableEmailProvider implements EmailProvider {
  private readonly logger = new Logger(ConfigurableEmailProvider.name);

  constructor(private readonly configService: ConfigService) {}

  async send(message: OutboundEmailMessage): Promise<EmailSendResult> {
    const apiUrl = this.configService.get<string>('EMAIL_PROVIDER_API_URL');
    const apiKey = this.configService.get<string>('EMAIL_PROVIDER_API_KEY');
    const fromAddress = this.configService.get<string>('EMAIL_FROM_ADDRESS');

    if (!apiUrl || !apiKey || !fromAddress) {
      return { status: 'UNAVAILABLE', error: 'EMAIL_PROVIDER_NOT_CONFIGURED' };
    }

    if (!apiUrl.startsWith('https://')) {
      this.logger.error('EMAIL_PROVIDER_API_URL must use HTTPS');
      return { status: 'FAILED', error: 'INSECURE_EMAIL_ENDPOINT' };
    }

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'Idempotency-Key': message.idempotencyKey,
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        return { status: 'FAILED', error: `EMAIL_HTTP_${response.status}` };
      }

      return { status: 'SENT' };
    } catch (error) {
      const errName = error instanceof Error ? error.name : 'UnknownError';
      this.logger.error(`Transactional email delivery failed: ${errName}`);
      return { status: 'FAILED', error: `EMAIL_SEND_${errName}` };
    }
  }
}
