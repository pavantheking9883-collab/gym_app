import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { validateApiEnv } from './config/env.validation';
import { createPinoConfig } from './common/logger/pino-logger.config';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { CorrelationAndEnvelopeInterceptor } from './common/interceptors/correlation-envelope.interceptor';
import { HealthModule } from './modules/health/health.module';
import { DomainBoundariesModule } from './modules/domain-boundaries.module';
import { S3StorageService } from './infra/storage.service';
import { RealtimeGateway } from './infra/realtime.gateway';
import { EnvSecretsService, LoggingErrorMonitor } from './infra/secrets.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateApiEnv,
      envFilePath: ['../../.env', '.env'],
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        createPinoConfig(config.get<string>('LOG_LEVEL', 'info')),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: config.get<number>('RATE_LIMIT_TTL_SEC', 60) * 1000,
          limit: config.get<number>('RATE_LIMIT_MAX', 100),
        },
      ],
    }),
    HealthModule,
    DomainBoundariesModule,
  ],
  providers: [
    S3StorageService,
    RealtimeGateway,
    EnvSecretsService,
    LoggingErrorMonitor,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: CorrelationAndEnvelopeInterceptor },
  ],
})
export class AppModule {}
