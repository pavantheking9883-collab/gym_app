import type { Params } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';

export function createPinoConfig(logLevel: string): Params {
  return {
    pinoHttp: {
      level: logLevel,
      genReqId: (req) => (req.headers['x-request-id'] as string) ?? randomUUID(),
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.body.password',
          'req.body.otp',
          'req.body.refreshToken',
          'req.body.token',
          '*.passwordHash',
          '*.secret',
        ],
        censor: '[REDACTED]',
      },
      customProps: (req) => ({
        requestId: req.id,
      }),
    },
  };
}
