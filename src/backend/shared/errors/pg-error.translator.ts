import {
  ConflictDomainException,
  InfrastructureException,
  NotFoundDomainException,
  ValidationException,
} from './app.exception.ts';
import { ErrorCode } from './error-codes.ts';

interface PgErrorShape {
  code?: string;
  constraint?: string;
  cause?: PgErrorShape;
}

function extractPgError(error: unknown): PgErrorShape | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const candidate = error as PgErrorShape;
  if (typeof candidate.code === 'string') {
    return candidate;
  }
  if (candidate.cause && typeof candidate.cause === 'object') {
    return extractPgError(candidate.cause);
  }
  return undefined;
}

export function translateDatabaseError(error: unknown, contextLabel: string): never {
  const pgErr = extractPgError(error);

  if (pgErr?.code === '23505') {
    const constraint = pgErr.constraint ?? '';
    if (constraint.includes('email')) {
      throw new ConflictDomainException(
        ErrorCode.AUTH_EMAIL_ALREADY_EXISTS,
        'An account with this email address already exists.',
      );
    }
    if (constraint.includes('username')) {
      throw new ConflictDomainException(
        ErrorCode.AUTH_USERNAME_ALREADY_EXISTS,
        'That username is already taken.',
      );
    }
    if (constraint.includes('slug')) {
      throw new ConflictDomainException(
        ErrorCode.COMMUNITY_SLUG_TAKEN,
        'A community with this slug already exists.',
      );
    }
    throw new ConflictDomainException(
      ErrorCode.CONFLICT,
      'A record with the same unique identifier already exists.',
    );
  }

  if (pgErr?.code === '23503') {
    throw new NotFoundDomainException(
      ErrorCode.RESOURCE_NOT_FOUND,
      'A referenced record does not exist.',
    );
  }

  if (pgErr?.code === '22P02') {
    throw new ValidationException('Invalid identifier format supplied.');
  }

  console.error(`[DatabaseError] ${contextLabel}:`, error);
  throw new InfrastructureException(
    'Database operation failed. Please try again later.',
    error,
  );
}
