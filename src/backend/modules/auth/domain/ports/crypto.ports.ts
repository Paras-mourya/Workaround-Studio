import type { UserRole } from '../enums/user-role.enum.ts';

export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');
export const TOKEN_PROVIDER = Symbol('TOKEN_PROVIDER');

export interface IPasswordHasher {
  hash(plainPassword: string): Promise<string>;
  verify(plainPassword: string, encodedHash: string): Promise<boolean>;
  consumeConstantTime(plainPassword: string): Promise<void>;
}

export interface AccessTokenClaims {
  sub: string;
  email: string;
  username: string;
  role: UserRole;
  sid: string;
  tv: number;
  jti: string;
  type: 'access';
}

export interface RefreshTokenClaims {
  sub: string;
  sid: string;
  fid: string;
  tv: number;
  jti: string;
  type: 'refresh';
}

export interface IssuedTokenPair {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresInSeconds: number;
  refreshTokenExpiresAt: Date;
}

export interface ITokenProvider {
  issueTokenPair(params: {
    userId: string;
    email: string;
    username: string;
    role: UserRole;
    sessionId: string;
    familyId: string;
    tokenVersion: number;
  }): IssuedTokenPair;
  verifyAccessToken(token: string): AccessTokenClaims;
  verifyRefreshToken(token: string): RefreshTokenClaims;
  hashRefreshToken(rawRefreshToken: string): string;
}
