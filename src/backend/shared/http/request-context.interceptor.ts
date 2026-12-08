import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { type Observable, map } from 'rxjs';

export interface RequestWithContext extends Request {
  requestId?: string;
}

@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  public intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithContext>();
    const response = http.getResponse<Response>();

    const incomingId = request.headers['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && incomingId.trim().length > 0 && incomingId.length <= 64
        ? incomingId.trim()
        : `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

    request.requestId = requestId;
    response.setHeader('X-Request-Id', requestId);

    const startedAt = Date.now();

    return next.handle().pipe(
      map((data: unknown) => ({
        data,
        meta: {
          requestId,
          timestamp: new Date().toISOString(),
          durationMs: Date.now() - startedAt,
        },
      })),
    );
  }
}
