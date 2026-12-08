import type {
  AuthAuditLogRecord,
  AuthSessionRecord,
} from '../entities/auth-session.entity.ts';
import type { UserAggregate } from '../entities/user.entity.ts';
import type { AuthEventType, UserRole } from '../enums/user-role.enum.ts';

export const AUTH_REPOSITORY = Symbol('AUTH_REPOSITORY');

export interface CreateUserInput {
  email: string;
  username: string;
  displayName: string;
  passwordHash: string;
  role: UserRole;
  emailVerified: boolean;
}

export interface CreateSessionInput {
  id: string;
  userId: string;
  familyId: string;
  refreshTokenHash: string;
  userAgent: string;
  ipAddress: string;
  expiresAt: Date;
}

export interface RecordAuditLogInput {
  userId: string | null;
  eventType: AuthEventType;
  ipAddress: string;
  userAgent: string;
  metadata?: Record<string, unknown>;
}

export interface IAuthRepository {
  findUserById(id: string): Promise<UserAggregate | null>;
  findUserByEmail(email: string): Promise<UserAggregate | null>;
  findUserByUsername(username: string): Promise<UserAggregate | null>;
  createUser(input: CreateUserInput): Promise<UserAggregate>;
  updateLoginFailure(
    userId: string,
    failedLoginAttempts: number,
    lockedUntil: Date | null,
  ): Promise<void>;
  updateLoginSuccess(userId: string, lastLoginAt: Date): Promise<void>;
  updatePasswordAndRotateSession(params: {
    userId: string;
    expectedUserVersion: number;
    newPasswordHash: string;
    nextTokenVersion: number;
    changedAt: Date;
    newSession: CreateSessionInput;
  }): Promise<UserAggregate>;
  bumpTokenVersionAndRevokeAllSessions(
    userId: string,
    reason: string,
  ): Promise<{ revokedCount: number; tokenVersion: number }>;
  bootstrapInitialAdmin(userId: string): Promise<UserAggregate>;
  updateUserRole(
    userId: string,
    role: UserRole,
    expectedVersion?: number,
  ): Promise<UserAggregate>;

  createSession(input: CreateSessionInput): Promise<AuthSessionRecord>;
  findSessionById(sessionId: string): Promise<AuthSessionRecord | null>;
  findSessionByRefreshHash(refreshTokenHash: string): Promise<AuthSessionRecord | null>;
  rotateSession(params: {
    previousSessionId: string;
    expectedSessionVersion: number;
    newSession: CreateSessionInput;
  }): Promise<AuthSessionRecord>;
  revokeSession(sessionId: string, reason: string): Promise<void>;
  revokeTokenFamily(familyId: string, reason: string): Promise<number>;
  listUserSessions(userId: string): Promise<AuthSessionRecord[]>;

  recordAuditLog(input: RecordAuditLogInput): Promise<void>;
  listAuditLogs(options: { userId?: string; limit?: number }): Promise<AuthAuditLogRecord[]>;
}
