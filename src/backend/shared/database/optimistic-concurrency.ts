import {
  OptimisticConcurrencyException,
  ValidationException,
} from '../errors/app.exception.ts';

/**
 * Parses an HTTP If-Match header such as `"v3"`, `W/"v3"`, `"3"`, or `3`.
 */
export function parseVersionFromIfMatch(ifMatchHeader?: string | string[]): number | undefined {
  if (!ifMatchHeader) {
    return undefined;
  }
  const raw = Array.isArray(ifMatchHeader) ? ifMatchHeader[0] : ifMatchHeader;
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  const match = trimmed.match(/^(?:W\/)?"?v?(\d+)"?$/i);
  if (!match) {
    throw new ValidationException('Invalid If-Match ETag header format.', [
      {
        field: 'If-Match',
        message: 'Expected a version ETag such as "v1" or W/"v1".',
      },
    ]);
  }
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new ValidationException('Invalid version number in If-Match header.', [
      { field: 'If-Match', message: 'Version must be a positive integer.' },
    ]);
  }
  return parsed;
}

/**
 * Resolves the required OCC expectedVersion from either HTTP If-Match or body.expectedVersion.
 * If both are present and disagree, rejects the request with HTTP 400 ValidationException.
 */
export function resolveExpectedVersion(
  bodyVersion?: number,
  ifMatchHeader?: string | string[],
): number {
  const headerVersion = parseVersionFromIfMatch(ifMatchHeader);

  if (bodyVersion !== undefined && headerVersion !== undefined && bodyVersion !== headerVersion) {
    throw new ValidationException(
      'Conflicting version preconditions between If-Match header and request body.',
      [
        {
          field: 'expectedVersion',
          message: `Body version (${bodyVersion}) does not match If-Match header (${headerVersion}).`,
        },
      ],
    );
  }

  const resolved = headerVersion ?? bodyVersion;
  if (resolved === undefined || !Number.isSafeInteger(resolved) || resolved < 1) {
    throw new ValidationException(
      'Optimistic concurrency control requires an expectedVersion or If-Match ETag header.',
      [
        {
          field: 'expectedVersion',
          message: 'Provide expectedVersion (integer >= 1) in body or If-Match: "v<n>" header.',
        },
      ],
    );
  }

  return resolved;
}

export function formatEntityEtag(version: number): string {
  return `"v${version}"`;
}

export function throwOptimisticConflict(params: {
  entity: string;
  entityId: string;
  expectedVersion: number;
  currentVersion?: number | null;
}): never {
  throw new OptimisticConcurrencyException(params);
}
