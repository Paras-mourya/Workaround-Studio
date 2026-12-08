import { ErrorCode } from './error-codes.ts';

export interface ErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export interface AppExceptionOptions {
  code: ErrorCode;
  statusCode: number;
  message: string;
  details?: ErrorDetail[];
  cause?: unknown;
  isOperational?: boolean;
  retryAfterSeconds?: number;
}

/**
 * Framework-agnostic domain and application exception hierarchy.
 * Translated into RFC 7807 Problem Details exclusively at the HTTP boundary.
 */
export class AppException extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: ErrorDetail[];
  public readonly isOperational: boolean;
  public readonly retryAfterSeconds?: number;

  constructor(options: AppExceptionOptions) {
    super(options.message, options.cause ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
    this.retryAfterSeconds = options.retryAfterSeconds;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class ValidationException extends AppException {
  constructor(message = 'Request validation failed', details?: ErrorDetail[]) {
    super({
      code: ErrorCode.VALIDATION_FAILED,
      statusCode: 400,
      message,
      details,
    });
  }
}

export class DomainRuleException extends AppException {
  constructor(code: ErrorCode, message: string, details?: ErrorDetail[]) {
    super({
      code,
      statusCode: 422,
      message,
      details,
    });
  }
}

export class UnauthorizedDomainException extends AppException {
  constructor(
    code: ErrorCode = ErrorCode.AUTH_TOKEN_INVALID,
    message = 'Authentication is required to access this resource.',
    details?: ErrorDetail[],
  ) {
    super({
      code,
      statusCode: 401,
      message,
      details,
    });
  }
}

export class ForbiddenDomainException extends AppException {
  constructor(
    code: ErrorCode = ErrorCode.AUTH_INSUFFICIENT_PERMISSIONS,
    message = 'You do not have permission to perform this action.',
  ) {
    super({
      code,
      statusCode: 403,
      message,
    });
  }
}

export class NotFoundDomainException extends AppException {
  constructor(
    code: ErrorCode = ErrorCode.RESOURCE_NOT_FOUND,
    message = 'The requested resource was not found.',
  ) {
    super({
      code,
      statusCode: 404,
      message,
    });
  }
}

export class ConflictDomainException extends AppException {
  constructor(
    code: ErrorCode = ErrorCode.CONFLICT,
    message = 'A conflicting resource already exists.',
    details?: ErrorDetail[],
  ) {
    super({
      code,
      statusCode: 409,
      message,
      details,
    });
  }
}

export class OptimisticConcurrencyException extends AppException {
  constructor(params: {
    entity: string;
    entityId: string;
    expectedVersion: number;
    currentVersion?: number | null;
  }) {
    const currentHint =
      params.currentVersion !== undefined && params.currentVersion !== null
        ? ` Current server version is v${params.currentVersion}.`
        : '';
    super({
      code: ErrorCode.OPTIMISTIC_CONCURRENCY_CONFLICT,
      statusCode: 409,
      message: `Optimistic concurrency conflict on ${params.entity} (${params.entityId}): expected version v${params.expectedVersion}, but the record was modified concurrently.${currentHint} Reload the latest resource and retry.`,
      details: [
        { field: 'entity', message: params.entity },
        { field: 'entityId', message: params.entityId },
        { field: 'expectedVersion', message: String(params.expectedVersion) },
        ...(params.currentVersion !== undefined && params.currentVersion !== null
          ? [{ field: 'currentVersion', message: String(params.currentVersion) }]
          : []),
      ],
    });
  }
}

export class AccountLockedException extends AppException {
  constructor(lockedUntil: Date) {
    super({
      code: ErrorCode.AUTH_ACCOUNT_LOCKED,
      statusCode: 423,
      message: `Account is temporarily locked due to repeated failed sign-in attempts. Try again after ${lockedUntil.toISOString()}.`,
      details: [{ field: 'lockedUntil', message: lockedUntil.toISOString() }],
    });
  }
}

export class RateLimitDomainException extends AppException {
  constructor(retryAfterSeconds: number) {
    super({
      code: ErrorCode.RATE_LIMITED,
      statusCode: 429,
      message: `Too many requests. Please wait ${retryAfterSeconds} second(s) before retrying.`,
      retryAfterSeconds,
      details: [{ field: 'retryAfterSeconds', message: String(retryAfterSeconds) }],
    });
  }
}

export class InfrastructureException extends AppException {
  constructor(
    message = 'An internal data operation failed. Please try again later.',
    cause?: unknown,
  ) {
    super({
      code: ErrorCode.DATABASE_ERROR,
      statusCode: 500,
      message,
      cause,
      isOperational: false,
    });
  }
}
