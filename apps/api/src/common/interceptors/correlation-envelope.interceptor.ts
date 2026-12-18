import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable()
export class CorrelationAndEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request & { id?: string }>();
    const response = http.getResponse<Response>();

    const existingId = request.headers['x-request-id'];
    const requestId =
      typeof existingId === 'string' && existingId.length > 0 ? existingId : randomUUID();

    request.id = requestId;
    response.setHeader('X-Request-Id', requestId);

    return next.handle().pipe(
      map((data) => {
        if (data && typeof data === 'object' && 'data' in data) {
          return data;
        }
        return { data, meta: { requestId } };
      }),
    );
  }
}
