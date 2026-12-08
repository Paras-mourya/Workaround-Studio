import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { RateLimitDomainException } from '../errors/app.exception.ts';

export interface RateLimitPolicy {
  limit: number;
  windowMs: number;
  keyPrefix: string;
}

export const RATE_LIMIT_POLICY_KEY = 'threadline_rate_limit_policy';

export const RateLimit = (policy: RateLimitPolicy) =>
  SetMetadata(RATE_LIMIT_POLICY_KEY, policy);

/**
 * Sliding-window in-process rate limiter guard with bounded memory cleanup.
 * In multi-replica deployments, swap the bucket map for a Redis Lua sliding window.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, number[]>();
  private lastPrunedAt = Date.now();

  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    const policy = this.reflector.getAllAndOverride<RateLimitPolicy | undefined>(
      RATE_LIMIT_POLICY_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!policy) {
      return true;
    }

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const forwarded = req.headers['x-forwarded-for'];
    const clientIp =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : req.ip || '127.0.0.1';

    const now = Date.now();
    this.pruneExpiredBuckets(now, policy.windowMs);

    const key = `${policy.keyPrefix}:${clientIp}`;
    const windowStart = now - policy.windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((ts) => ts > windowStart);

    res.setHeader('X-RateLimit-Limit', String(policy.limit));

    if (timestamps.length >= policy.limit) {
      const oldest = timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + policy.windowMs - now) / 1000),
      );
      res.setHeader('X-RateLimit-Remaining', '0');
      this.buckets.set(key, timestamps);
      throw new RateLimitDomainException(retryAfterSeconds);
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    res.setHeader(
      'X-RateLimit-Remaining',
      String(Math.max(0, policy.limit - timestamps.length)),
    );

    return true;
  }

  private pruneExpiredBuckets(now: number, maxWindowMs: number): void {
    if (now - this.lastPrunedAt < 60_000 && this.buckets.size < 2000) {
      return;
    }
    this.lastPrunedAt = now;
    const cutoff = now - Math.max(maxWindowMs, 60_000);
    for (const [key, timestamps] of this.buckets.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, active);
      }
    }
  }
}
