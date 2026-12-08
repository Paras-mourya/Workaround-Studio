import { Inject, Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import { DomainEventBus } from '../../../../shared/domain/domain-event-bus.ts';
import {
  AccountLockedException,
  ConflictDomainException,
  DomainRuleException,
  ForbiddenDomainException,
  NotFoundDomainException,
  UnauthorizedDomainException,
} from '../../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../../shared/errors/error-codes.ts';
import {
  isSessionActive,
  type PublicSessionView,
} from '../../domain/entities/auth-session.entity.ts';
import type {
  PublicUserProfile,
  UserAggregate,
} from '../../domain/entities/user.entity.ts';
import { AuthEventType, UserRole } from '../../domain/enums/user-role.enum.ts';
import {
  type IPasswordHasher,
  type ITokenProvider,
  PASSWORD_HASHER,
  TOKEN_PROVIDER,
} from '../../domain/ports/crypto.ports.ts';
import {
  AUTH_REPOSITORY,
  type IAuthRepository,
} from '../../domain/repositories/auth.repository.port.ts';
import { Email } from '../../domain/value-objects/email.vo.ts';
import { PasswordPolicy } from '../../domain/value-objects/password-policy.vo.ts';
import { Username } from '../../domain/value-objects/username.vo.ts';
import type {
  ChangePasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
} from '../dto/auth.dto.ts';

export interface ClientRequestMeta {
  ipAddress: string;
  userAgent: string;
}

export interface AuthTokenResponse {
  user: PublicUserProfile;
  tokens: {
    accessToken: string;
    refreshToken: string;
    tokenType: 'Bearer';
    expiresIn: number;
  };
  sessionId: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_REPOSITORY) private readonly authRepo: IAuthRepository,
    @Inject(PASSWORD_HASHER) private readonly passwordHasher: IPasswordHasher,
    @Inject(TOKEN_PROVIDER) private readonly tokenProvider: ITokenProvider,
    @Inject(DomainEventBus) private readonly eventBus: DomainEventBus,
  ) {}

  public async register(
    dto: RegisterDto,
    meta: ClientRequestMeta,
  ): Promise<AuthTokenResponse> {
    const email = Email.create(dto.email);
    const username = Username.create(dto.username);

    PasswordPolicy.assertStrong(dto.password, {
      email: email.value,
      username: username.value,
    });

    const [existingEmail, existingUsername] = await Promise.all([
      this.authRepo.findUserByEmail(email.value),
      this.authRepo.findUserByUsername(username.value),
    ]);

    if (existingEmail) {
      throw new ConflictDomainException(
        ErrorCode.AUTH_EMAIL_ALREADY_EXISTS,
        'An account with this email address already exists.',
      );
    }

    if (existingUsername) {
      throw new ConflictDomainException(
        ErrorCode.AUTH_USERNAME_ALREADY_EXISTS,
        `Username u/${username.value} is already taken.`,
      );
    }

    const passwordHash = await this.passwordHasher.hash(dto.password);
    const user = await this.authRepo.createUser({
      email: email.value,
      username: username.value,
      displayName: dto.displayName.trim(),
      passwordHash,
      role: UserRole.USER,
      emailVerified: false,
    });

    const issued = await this.createNewSessionFamily(user, meta);

    await this.authRepo.recordAuditLog({
      userId: user.id,
      eventType: AuthEventType.REGISTER,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { username: user.username },
    });

    await this.eventBus.publish([
      {
        eventName: 'auth.user_registered',
        occurredAt: new Date(),
        aggregateId: user.id,
        payload: { username: user.username, email: user.email },
      },
    ]);

    return issued;
  }

  public async login(
    dto: LoginDto,
    meta: ClientRequestMeta,
  ): Promise<AuthTokenResponse> {
    const email = Email.create(dto.email);
    const user = await this.authRepo.findUserByEmail(email.value);

    // Equalize CPU timing to defeat account-enumeration probes
    if (!user || !user.passwordHash) {
      await this.passwordHasher.consumeConstantTime(dto.password);
      await this.authRepo.recordAuditLog({
        userId: user?.id ?? null,
        eventType: AuthEventType.LOGIN_FAILED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'invalid_credentials' },
      });
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_INVALID_CREDENTIALS,
        'Invalid email or password.',
      );
    }

    if (user.isSuspended()) {
      throw new ForbiddenDomainException(
        ErrorCode.AUTH_ACCOUNT_SUSPENDED,
        'This account has been suspended.',
      );
    }

    if (user.isLocked()) {
      throw new AccountLockedException(user.lockedUntil!);
    }

    const passwordMatches = await this.passwordHasher.verify(
      dto.password,
      user.passwordHash,
    );

    if (!passwordMatches) {
      const failure = user.recordFailedLogin();
      await this.authRepo.updateLoginFailure(
        user.id,
        failure.failedLoginAttempts,
        failure.lockedUntil,
      );

      await this.authRepo.recordAuditLog({
        userId: user.id,
        eventType: failure.justLocked
          ? AuthEventType.ACCOUNT_LOCKED
          : AuthEventType.LOGIN_FAILED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: {
          failedAttempts: failure.failedLoginAttempts,
          lockedUntil: failure.lockedUntil?.toISOString() ?? null,
        },
      });

      await this.eventBus.publish(user.pullDomainEvents());

      if (failure.justLocked && failure.lockedUntil) {
        throw new AccountLockedException(failure.lockedUntil);
      }

      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_INVALID_CREDENTIALS,
        'Invalid email or password.',
      );
    }

    const now = new Date();
    user.recordSuccessfulLogin(now);
    await this.authRepo.updateLoginSuccess(user.id, now);
    const issued = await this.createNewSessionFamily(user, meta);

    await this.authRepo.recordAuditLog({
      userId: user.id,
      eventType: AuthEventType.LOGIN_SUCCESS,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { sessionId: issued.sessionId },
    });

    await this.eventBus.publish(user.pullDomainEvents());
    return issued;
  }

  public async refreshTokens(
    dto: RefreshTokenDto,
    meta: ClientRequestMeta,
  ): Promise<AuthTokenResponse> {
    const claims = this.tokenProvider.verifyRefreshToken(dto.refreshToken);
    const tokenHash = this.tokenProvider.hashRefreshToken(dto.refreshToken);
    const existingSession = await this.authRepo.findSessionByRefreshHash(tokenHash);

    if (!existingSession) {
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
        'Refresh token does not match any active session.',
      );
    }

    // Reuse detection: replaying an already-rotated or revoked token revokes the entire family
    if (existingSession.isRevoked) {
      const revokedCount = await this.authRepo.revokeTokenFamily(
        existingSession.familyId,
        'TOKEN_REUSE_DETECTED',
      );

      await this.authRepo.recordAuditLog({
        userId: existingSession.userId,
        eventType: AuthEventType.TOKEN_REUSE_DETECTED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: {
          compromisedSessionId: existingSession.id,
          familyId: existingSession.familyId,
          revokedFamilySessions: revokedCount,
        },
      });

      await this.eventBus.publish([
        {
          eventName: 'auth.token_reuse_detected',
          occurredAt: new Date(),
          aggregateId: existingSession.userId,
          payload: {
            familyId: existingSession.familyId,
            compromisedSessionId: existingSession.id,
          },
        },
      ]);

      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_TOKEN_REUSE_DETECTED,
        'Refresh token reuse detected. The entire session family has been revoked for security.',
      );
    }

    if (!isSessionActive(existingSession)) {
      await this.authRepo.revokeSession(existingSession.id, 'EXPIRED');
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_REFRESH_TOKEN_INVALID,
        'Refresh session has expired. Please sign in again.',
      );
    }

    const user = await this.authRepo.findUserById(claims.sub);
    if (!user || user.isSuspended()) {
      await this.authRepo.revokeTokenFamily(
        existingSession.familyId,
        'ACCOUNT_UNAVAILABLE',
      );
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_TOKEN_INVALID,
        'Associated user account is no longer active.',
      );
    }

    if (user.tokenVersion !== claims.tv) {
      await this.authRepo.revokeTokenFamily(
        existingSession.familyId,
        'TOKEN_VERSION_MISMATCH',
      );
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_TOKEN_VERSION_MISMATCH,
        'Session was invalidated by a recent security change. Please sign in again.',
      );
    }

    const nextSessionId = crypto.randomUUID();
    const pair = this.tokenProvider.issueTokenPair({
      userId: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      sessionId: nextSessionId,
      familyId: existingSession.familyId,
      tokenVersion: user.tokenVersion,
    });

    await this.authRepo.rotateSession({
      previousSessionId: existingSession.id,
      expectedSessionVersion: existingSession.version,
      newSession: {
        id: nextSessionId,
        userId: user.id,
        familyId: existingSession.familyId,
        refreshTokenHash: this.tokenProvider.hashRefreshToken(pair.refreshToken),
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt: pair.refreshTokenExpiresAt,
      },
    });

    await this.authRepo.recordAuditLog({
      userId: user.id,
      eventType: AuthEventType.TOKEN_REFRESH,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: {
        previousSessionId: existingSession.id,
        newSessionId: nextSessionId,
        familyId: existingSession.familyId,
      },
    });

    return {
      user: user.toPublicProfile(),
      tokens: {
        accessToken: pair.accessToken,
        refreshToken: pair.refreshToken,
        tokenType: 'Bearer',
        expiresIn: pair.accessTokenExpiresInSeconds,
      },
      sessionId: nextSessionId,
    };
  }

  public async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    meta: ClientRequestMeta,
  ): Promise<AuthTokenResponse> {
    const user = await this.authRepo.findUserById(userId);
    if (!user || !user.passwordHash) {
      throw new NotFoundDomainException(
        ErrorCode.RESOURCE_NOT_FOUND,
        'User account was not found.',
      );
    }

    const currentMatches = await this.passwordHasher.verify(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!currentMatches) {
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_INVALID_CREDENTIALS,
        'Current password is incorrect.',
      );
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new DomainRuleException(
        ErrorCode.AUTH_PASSWORD_REUSE_FORBIDDEN,
        'New password must be different from your current password.',
      );
    }

    PasswordPolicy.assertStrong(dto.newPassword, {
      email: user.email,
      username: user.username,
    });

    const now = new Date();
    const nextTokenVersion = user.recordPasswordChanged(now);
    const newPasswordHash = await this.passwordHasher.hash(dto.newPassword);

    const freshSessionId = crypto.randomUUID();
    const freshFamilyId = crypto.randomUUID();
    const pair = this.tokenProvider.issueTokenPair({
      userId: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      sessionId: freshSessionId,
      familyId: freshFamilyId,
      tokenVersion: nextTokenVersion,
    });

    const updatedUser = await this.authRepo.updatePasswordAndRotateSession({
      userId: user.id,
      expectedUserVersion: user.version,
      newPasswordHash,
      nextTokenVersion,
      changedAt: now,
      newSession: {
        id: freshSessionId,
        userId: user.id,
        familyId: freshFamilyId,
        refreshTokenHash: this.tokenProvider.hashRefreshToken(pair.refreshToken),
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt: pair.refreshTokenExpiresAt,
      },
    });

    await this.authRepo.recordAuditLog({
      userId: user.id,
      eventType: AuthEventType.PASSWORD_CHANGED,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { nextTokenVersion, newSessionId: freshSessionId },
    });

    await this.eventBus.publish(user.pullDomainEvents());

    return {
      user: updatedUser.toPublicProfile(),
      tokens: {
        accessToken: pair.accessToken,
        refreshToken: pair.refreshToken,
        tokenType: 'Bearer',
        expiresIn: pair.accessTokenExpiresInSeconds,
      },
      sessionId: freshSessionId,
    };
  }

  public async logoutCurrentSession(
    userId: string,
    sessionId: string,
    meta: ClientRequestMeta,
  ): Promise<{ revoked: boolean }> {
    await this.authRepo.revokeSession(sessionId, 'USER_LOGOUT');
    await this.authRepo.recordAuditLog({
      userId,
      eventType: AuthEventType.SESSION_REVOKED,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { sessionId, reason: 'USER_LOGOUT' },
    });
    return { revoked: true };
  }

  public async revokeSessionById(
    userId: string,
    sessionId: string,
    meta: ClientRequestMeta,
  ): Promise<{ revoked: boolean; sessionId: string }> {
    const session = await this.authRepo.findSessionById(sessionId);
    if (!session || session.userId !== userId) {
      throw new NotFoundDomainException(
        ErrorCode.AUTH_SESSION_NOT_FOUND,
        'Session was not found for this account.',
      );
    }

    await this.authRepo.revokeSession(sessionId, 'MANUAL_REVOCATION');
    await this.authRepo.recordAuditLog({
      userId,
      eventType: AuthEventType.SESSION_REVOKED,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { sessionId, reason: 'MANUAL_REVOCATION' },
    });

    return { revoked: true, sessionId };
  }

  public async revokeAllSessions(
    userId: string,
    meta: ClientRequestMeta,
  ): Promise<{ revokedCount: number; tokenVersion: number }> {
    const result = await this.authRepo.bumpTokenVersionAndRevokeAllSessions(
      userId,
      'REVOKE_ALL_DEVICES',
    );
    await this.authRepo.recordAuditLog({
      userId,
      eventType: AuthEventType.ALL_SESSIONS_REVOKED,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: result,
    });
    return result;
  }

  public async bootstrapInitialAdmin(
    userId: string,
    meta: ClientRequestMeta,
  ): Promise<PublicUserProfile> {
    const promoted = await this.authRepo.bootstrapInitialAdmin(userId);
    await this.authRepo.recordAuditLog({
      userId,
      eventType: AuthEventType.ADMIN_BOOTSTRAPPED,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { role: promoted.role },
    });
    return promoted.toPublicProfile();
  }

  public async getProfile(userId: string): Promise<PublicUserProfile> {
    const user = await this.authRepo.findUserById(userId);
    if (!user) {
      throw new NotFoundDomainException(
        ErrorCode.RESOURCE_NOT_FOUND,
        'User profile was not found.',
      );
    }
    return user.toPublicProfile();
  }

  public async listSessions(
    userId: string,
    currentSessionId: string,
  ): Promise<PublicSessionView[]> {
    const sessions = await this.authRepo.listUserSessions(userId);
    return sessions.map((s) => ({
      id: s.id,
      familyId: s.familyId,
      userAgent: s.userAgent,
      ipAddress: s.ipAddress,
      isRevoked: s.isRevoked,
      revokedReason: s.revokedReason,
      isCurrent: s.id === currentSessionId,
      version: s.version,
      expiresAt: s.expiresAt.toISOString(),
      createdAt: s.createdAt.toISOString(),
      lastUsedAt: s.lastUsedAt.toISOString(),
    }));
  }

  public async getAuditLogs(userId: string, role: UserRole) {
    const logs = await this.authRepo.listAuditLogs({
      userId: role === UserRole.ADMIN ? undefined : userId,
      limit: 30,
    });
    return logs.map((log) => ({
      id: log.id,
      userId: log.userId,
      eventType: log.eventType,
      ipAddress: log.ipAddress,
      userAgent: log.userAgent,
      metadata: log.metadata,
      createdAt: log.createdAt.toISOString(),
    }));
  }

  public async updateUserRole(
    actorId: string,
    targetUserId: string,
    newRole: UserRole,
    meta: ClientRequestMeta,
    expectedVersion?: number,
  ): Promise<PublicUserProfile> {
    const updated = await this.authRepo.updateUserRole(
      targetUserId,
      newRole,
      expectedVersion,
    );
    await this.authRepo.recordAuditLog({
      userId: actorId,
      eventType: AuthEventType.ROLE_CHANGED,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { targetUserId, newRole, tokenVersion: updated.tokenVersion },
    });
    return updated.toPublicProfile();
  }

  private async createNewSessionFamily(
    user: UserAggregate,
    meta: ClientRequestMeta,
  ): Promise<AuthTokenResponse> {
    const sessionId = crypto.randomUUID();
    const familyId = crypto.randomUUID();
    const pair = this.tokenProvider.issueTokenPair({
      userId: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      sessionId,
      familyId,
      tokenVersion: user.tokenVersion,
    });

    await this.authRepo.createSession({
      id: sessionId,
      userId: user.id,
      familyId,
      refreshTokenHash: this.tokenProvider.hashRefreshToken(pair.refreshToken),
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      expiresAt: pair.refreshTokenExpiresAt,
    });

    return {
      user: user.toPublicProfile(),
      tokens: {
        accessToken: pair.accessToken,
        refreshToken: pair.refreshToken,
        tokenType: 'Bearer',
        expiresIn: pair.accessTokenExpiresInSeconds,
      },
      sessionId,
    };
  }
}
