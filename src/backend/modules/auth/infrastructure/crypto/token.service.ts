import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { UnauthorizedDomainException } from '../../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../../shared/errors/error-codes.ts';
import type { UserRole } from '../../domain/enums/user-role.enum.ts';
import type {
  AccessTokenClaims,
  IssuedTokenPair,
  ITokenProvider,
  RefreshTokenClaims,
} from '../../domain/ports/crypto.ports.ts';

const ACCESS_TTL_SECONDS = 15 * 60; // 15 minutes
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const ISSUER = 'threadline-auth';
const AUDIENCE = 'threadline-api';

@Injectable()
export class TokenService implements ITokenProvider {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;

  constructor() {
    this.accessSecret =
      process.env.JWT_ACCESS_SECRET && process.env.JWT_ACCESS_SECRET.length >= 32
        ? process.env.JWT_ACCESS_SECRET
        : crypto.randomBytes(32).toString('hex');

    this.refreshSecret =
      process.env.JWT_REFRESH_SECRET && process.env.JWT_REFRESH_SECRET.length >= 32
        ? process.env.JWT_REFRESH_SECRET
        : crypto.randomBytes(32).toString('hex');
  }

  public issueTokenPair(params: {
    userId: string;
    email: string;
    username: string;
    role: UserRole;
    sessionId: string;
    familyId: string;
    tokenVersion: number;
  }): IssuedTokenPair {
    const accessClaims: AccessTokenClaims = {
      sub: params.userId,
      email: params.email,
      username: params.username,
      role: params.role,
      sid: params.sessionId,
      tv: params.tokenVersion,
      jti: crypto.randomUUID(),
      type: 'access',
    };

    const refreshClaims: RefreshTokenClaims = {
      sub: params.userId,
      sid: params.sessionId,
      fid: params.familyId,
      tv: params.tokenVersion,
      jti: crypto.randomUUID(),
      type: 'refresh',
    };

    const accessToken = jwt.sign(accessClaims, this.accessSecret, {
      algorithm: 'HS256',
      expiresIn: ACCESS_TTL_SECONDS,
      issuer: ISSUER,
      audience: AUDIENCE,
    });

    const refreshToken = jwt.sign(refreshClaims, this.refreshSecret, {
      algorithm: 'HS256',
      expiresIn: REFRESH_TTL_SECONDS,
      issuer: ISSUER,
      audience: AUDIENCE,
    });

    return {
      accessToken,
      refreshToken,
      accessTokenExpiresInSeconds: ACCESS_TTL_SECONDS,
      refreshTokenExpiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
    };
  }

  public verifyAccessToken(token: string): AccessTokenClaims {
    try {
      const decoded = jwt.verify(token, this.accessSecret, {
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
      }) as AccessTokenClaims;

      if (
        decoded.type !== 'access' ||
        !decoded.sub ||
        !decoded.sid ||
        typeof decoded.tv !== 'number'
      ) {
        throw new UnauthorizedDomainException(
          ErrorCode.AUTH_TOKEN_INVALID,
          'Malformed access token claims.',
        );
      }
      return decoded;
    } catch (error) {
      if (error instanceof UnauthorizedDomainException) {
        throw error;
      }
      if (error instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedDomainException(
          ErrorCode.AUTH_TOKEN_EXPIRED,
          'Access token has expired. Refresh your session to continue.',
        );
      }
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_TOKEN_INVALID,
        'Invalid access token signature or payload.',
      );
    }
  }

  public verifyRefreshToken(token: string): RefreshTokenClaims {
    try {
      const decoded = jwt.verify(token, this.refreshSecret, {
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
      }) as RefreshTokenClaims;

      if (
        decoded.type !== 'refresh' ||
        !decoded.sub ||
        !decoded.sid ||
        !decoded.fid ||
        typeof decoded.tv !== 'number'
      ) {
        throw new UnauthorizedDomainException(
          ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
          'Malformed refresh token claims.',
        );
      }
      return decoded;
    } catch (error) {
      if (error instanceof UnauthorizedDomainException) {
        throw error;
      }
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
        'Refresh token is invalid or expired.',
      );
    }
  }

  public hashRefreshToken(rawRefreshToken: string): string {
    return crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
  }
}
