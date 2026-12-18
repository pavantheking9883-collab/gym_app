import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SecretsProvider {
  getSecret(key: string): string;
}

export interface ErrorMonitor {
  captureException(err: unknown, context?: Record<string, unknown>): void;
}

@Injectable()
export class EnvSecretsService implements SecretsProvider {
  constructor(private readonly configService: ConfigService) {}

  getSecret(key: string): string {
    return this.configService.getOrThrow<string>(key);
  }
}

@Injectable()
export class LoggingErrorMonitor implements ErrorMonitor {
  private readonly logger = new Logger('ErrorMonitor');

  captureException(err: unknown, context?: Record<string, unknown>): void {
    const message = err instanceof Error ? err.message : String(err);
    this.logger.error({ message, context }, 'Captured exception via ErrorMonitor abstraction');
  }
}
