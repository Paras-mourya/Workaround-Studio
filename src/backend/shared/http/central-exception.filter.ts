import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppException, type ErrorDetail } from '../errors/app.exception.ts';
import { ErrorCode } from '../errors/error-codes.ts';

export interface ProblemDetailsResponse {
  type: string;
  title: string;
  status: number;
  code: ErrorCode | string;
  detail: string;
  instance: string;
  requestId: string;
  timestamp: string;
  errors?: ErrorDetail[];
}

@Catch()
export class CentralExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(CentralExceptionFilter.name);

  public catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();

    const requestId =
      request.requestId ||
      (typeof request.headers['x-request-id'] === 'string'
        ? request.headers['x-request-id']
        : 'req-unknown');
    const instance = request.originalUrl || request.url;
    const timestamp = new Date().toISOString();

    if (exception instanceof AppException) {
      if (!exception.isOperational || exception.statusCode >= 500) {
        this.logger.error(
          `[${requestId}] ${exception.code}: ${exception.message}`,
          exception.stack,
        );
      } else {
        this.logger.warn(
          `[${requestId}] ${exception.statusCode} ${exception.code}: ${exception.message}`,
        );
      }

      const payload: ProblemDetailsResponse = {
        type: `https://api.threadline.dev/errors/${exception.code.toLowerCase()}`,
        title: this.statusTitle(exception.statusCode),
        status: exception.statusCode,
        code: exception.code,
        detail: exception.message,
        instance,
        requestId,
        timestamp,
        ...(exception.details?.length ? { errors: exception.details } : {}),
      };

      if (exception.retryAfterSeconds !== undefined) {
        response.setHeader('Retry-After', String(exception.retryAfterSeconds));
      }

      response
        .status(exception.statusCode)
        .setHeader('Content-Type', 'application/problem+json')
        .setHeader('X-Request-Id', requestId)
        .json(payload);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const rawResponse = exception.getResponse();
      const detail =
        typeof rawResponse === 'string'
          ? rawResponse
          : typeof rawResponse === 'object' &&
              rawResponse !== null &&
              'message' in rawResponse
            ? Array.isArray((rawResponse as { message: unknown }).message)
              ? (rawResponse as { message: string[] }).message.join('; ')
              : String((rawResponse as { message: unknown }).message)
            : exception.message;

      const code =
        status === HttpStatus.NOT_FOUND
          ? ErrorCode.RESOURCE_NOT_FOUND
          : status === HttpStatus.UNAUTHORIZED
            ? ErrorCode.AUTH_TOKEN_INVALID
            : status === HttpStatus.FORBIDDEN
              ? ErrorCode.AUTH_INSUFFICIENT_PERMISSIONS
              : status === HttpStatus.BAD_REQUEST
                ? ErrorCode.BAD_REQUEST
                : ErrorCode.INTERNAL_SERVER_ERROR;

      const payload: ProblemDetailsResponse = {
        type: `https://api.threadline.dev/errors/${code.toLowerCase()}`,
        title: this.statusTitle(status),
        status,
        code,
        detail,
        instance,
        requestId,
        timestamp,
      };

      response
        .status(status)
        .setHeader('Content-Type', 'application/problem+json')
        .setHeader('X-Request-Id', requestId)
        .json(payload);
      return;
    }

    this.logger.error(
      `[${requestId}] Unhandled exception`,
      exception instanceof Error ? exception.stack : String(exception),
    );

    const payload: ProblemDetailsResponse = {
      type: `https://api.threadline.dev/errors/${ErrorCode.INTERNAL_SERVER_ERROR.toLowerCase()}`,
      title: 'Internal Server Error',
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL_SERVER_ERROR,
      detail: 'An unexpected error occurred while processing the request.',
      instance,
      requestId,
      timestamp,
    };

    response
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .setHeader('Content-Type', 'application/problem+json')
      .setHeader('X-Request-Id', requestId)
      .json(payload);
  }

  private statusTitle(status: number): string {
    const titles: Record<number, string> = {
      400: 'Bad Request',
      401: 'Unauthorized',
      403: 'Forbidden',
      404: 'Not Found',
      409: 'Conflict',
      422: 'Unprocessable Entity',
      423: 'Locked',
      429: 'Too Many Requests',
      500: 'Internal Server Error',
      503: 'Service Unavailable',
    };
    return titles[status] ?? 'Error';
  }
}
