import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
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
    const brevoApiKey = this.configService.get<string>('BREVO_API_KEY');
    const smtpUser = this.configService.get<string>('SMTP_USER');
    const smtpPass = this.configService.get<string>('SMTP_PASS');
    const fromAddress = this.configService.get<string>('EMAIL_FROM_ADDRESS') ?? smtpUser;

    // 1. Brevo HTTPS REST API (Port 443 — never blocked on cloud free tiers like Render)
    if (brevoApiKey && fromAddress) {
      const match = fromAddress.match(/^(.*?)\s*<([^>]+)>$/);
      const senderName = match ? match[1]?.trim() || 'TFC I GYM' : 'TFC I GYM';
      const senderEmail = match ? match[2]?.trim() || fromAddress : fromAddress;
      try {
        const response = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'api-key': brevoApiKey.trim(),
          },
          body: JSON.stringify({
            sender: { name: senderName, email: senderEmail },
            to: [{ email: message.to }],
            subject: message.subject,
            textContent: message.text,
            htmlContent: message.html,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) {
          this.logger.error(`Brevo email delivery failed with HTTP ${response.status}`);
          return { status: 'FAILED', error: `BREVO_HTTP_${response.status}` };
        }
        return { status: 'SENT' };
      } catch (error) {
        const errName = error instanceof Error ? error.name : 'UnknownError';
        this.logger.error(`Brevo email delivery failed: ${errName}`);
        return { status: 'FAILED', error: `BREVO_SEND_${errName}` };
      }
    }

    // 2. Direct Gmail / SMTP transport (when SMTP_USER & SMTP_PASS are configured and ports open)
    if (smtpUser && smtpPass && fromAddress) {
      const smtpHost = this.configService.get<string>('SMTP_HOST') ?? 'smtp.gmail.com';
      const smtpPort = Number(this.configService.get<string>('SMTP_PORT') ?? '465');
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: {
            user: smtpUser,
            pass: smtpPass.replace(/\s+/g, ''),
          },
          connectionTimeout: 10000,
          socketTimeout: 10000,
        });
        await transporter.sendMail({
          from: fromAddress,
          to: message.to,
          subject: message.subject,
          text: message.text,
          html: message.html,
        });
        return { status: 'SENT' };
      } catch (error) {
        const errCode =
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
            ? error.code
            : error instanceof Error
              ? error.name
              : 'UnknownError';
        this.logger.error(`SMTP email delivery failed: ${errCode}`);
        return { status: 'FAILED', error: `SMTP_SEND_${errCode}` };
      }
    }

    // 2. Fallback: HTTPS transactional email API (e.g. Resend)
    const apiUrl = this.configService.get<string>('EMAIL_PROVIDER_API_URL');
    const apiKey = this.configService.get<string>('EMAIL_PROVIDER_API_KEY');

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
