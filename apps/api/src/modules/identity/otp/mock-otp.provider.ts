import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OtpErrorCategory } from '@gym/types';
import {
  OtpProvider,
  OtpProviderError,
  OtpSendRequest,
  OtpSendResult,
} from './otp-provider.interface';

export interface MockOtpDeliveryRecord {
  requestId: string;
  challengeId: string;
  gymId: string;
  phoneE164: string;
  templatePurpose: string;
  templateRef: string;
  acceptedAt: Date;
  // Intentionally omits plaintext OTP code from stored/loggable metadata
}

@Injectable()
export class MockOtpProvider implements OtpProvider, OnModuleInit {
  readonly providerName = 'mock-otp-provider';
  private readonly logger = new Logger(MockOtpProvider.name);
  private readonly deliveries: MockOtpDeliveryRecord[] = [];
  private simulatedFailure: OtpErrorCategory | null = null;
  private simulatedDelayMs = 0;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const mode = this.configService.get<string>('OTP_PROVIDER_MODE', 'mock');
    if (nodeEnv === 'production' && mode === 'mock') {
      throw new OtpProviderError(
        'CONFIGURATION_ERROR',
        this.providerName,
        'MockOtpProvider cannot be initialized or used in production',
      );
    }
  }

  private assertNotProduction(): void {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    if (nodeEnv === 'production') {
      throw new OtpProviderError(
        'CONFIGURATION_ERROR',
        this.providerName,
        'MockOtpProvider cannot be initialized or used in production',
      );
    }
  }

  setSimulatedFailure(category: OtpErrorCategory | null): void {
    this.simulatedFailure = category;
  }

  setSimulatedDelayMs(delayMs: number): void {
    this.simulatedDelayMs = Math.max(0, delayMs);
  }

  getRecordedDeliveries(): ReadonlyArray<MockOtpDeliveryRecord> {
    return this.deliveries;
  }

  clearRecordedDeliveries(): void {
    this.deliveries.length = 0;
  }

  async sendOtp(request: OtpSendRequest): Promise<OtpSendResult> {
    this.assertNotProduction();

    const timeoutMs = request.timeoutMs ?? 3000;
    const deliveryPromise = this.executeMockSend(request);

    if (timeoutMs > 0) {
      let timer: NodeJS.Timeout | undefined;
      try {
        return await Promise.race([
          deliveryPromise,
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => {
              reject(
                new OtpProviderError(
                  'PROVIDER_TIMEOUT',
                  this.providerName,
                  `MockOtpProvider timed out after ${timeoutMs}ms`,
                ),
              );
            }, timeoutMs);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    return deliveryPromise;
  }

  private async executeMockSend(request: OtpSendRequest): Promise<OtpSendResult> {
    if (this.simulatedDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.simulatedDelayMs));
    }

    if (this.simulatedFailure) {
      throw new OtpProviderError(
        this.simulatedFailure,
        this.providerName,
        `Simulated OTP provider failure: ${this.simulatedFailure}`,
      );
    }

    const acceptedAt = new Date();
    this.deliveries.push({
      requestId: request.requestId,
      challengeId: request.challengeId,
      gymId: request.gymId,
      phoneE164: request.phoneE164,
      templatePurpose: request.templatePurpose,
      templateRef: request.templateRef,
      acceptedAt,
    });

    // Never log plaintext OTP code
    this.logger.debug(
      {
        requestId: request.requestId,
        challengeId: request.challengeId,
        gymId: request.gymId,
        purpose: request.templatePurpose,
      },
      'MockOtpProvider accepted OTP delivery (non-production)',
    );

    return {
      accepted: true,
      providerName: this.providerName,
      providerMessageId: `mock-${request.requestId}`,
      acceptedAt,
    };
  }
}
