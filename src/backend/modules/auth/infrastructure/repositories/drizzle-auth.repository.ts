import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Database } from '../../../../../db/index.ts';
import { authAuditLogs, authSessions, users } from '../../../../../db/schema.ts';
import { DRIZZLE_DB } from '../../../../shared/database/shared-core.module.ts';
import {
  ConflictDomainException,
  NotFoundDomainException,
  OptimisticConcurrencyException,
} from '../../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../../shared/errors/error-codes.ts';
import { translateDatabaseError } from '../../../../shared/errors/pg-error.translator.ts';
import type {
  AuthAuditLogRecord,
  AuthSessionRecord,
} from '../../domain/entities/auth-session.entity.ts';
import { UserAggregate } from '../../domain/entities/user.entity.ts';
import { AccountStatus, UserRole } from '../../domain/enums/user-role.enum.ts';
import type {
  CreateSessionInput,
  CreateUserInput,
  IAuthRepository,
  RecordAuditLogInput,
} from '../../domain/repositories/auth.repository.port.ts';

@Injectable()
export class DrizzleAuthRepository implements IAuthRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  private mapUserRow(row: typeof users.$inferSelect): UserAggregate {
    return UserAggregate.rehydrate(row.id, {
      email: row.email,
      username: row.username,
      displayName: row.displayName,
      passwordHash: row.passwordHash,
      role: (row.role as UserRole) || UserRole.USER,
      status: (row.status as AccountStatus) || AccountStatus.ACTIVE,
      emailVerified: row.emailVerified,
      tokenVersion: row.tokenVersion,
      karma: row.karma,
      failedLoginAttempts: row.failedLoginAttempts,
      lockedUntil: row.lockedUntil,
      passwordChangedAt: row.passwordChangedAt,
      lastLoginAt: row.lastLoginAt,
      version: row.version,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  public async findUserById(id: string): Promise<UserAggregate | null> {
    try {
      const rows = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
      return rows[0] ? this.mapUserRow(rows[0]) : null;
    } catch (error) {
      translateDatabaseError(error, 'findUserById');
    }
  }

  public async findUserByEmail(email: string): Promise<UserAggregate | null> {
    try {
      const rows = await this.db
        .select()
        .from(users)
        .where(eq(users.email, email.toLowerCase()))
        .limit(1);
      return rows[0] ? this.mapUserRow(rows[0]) : null;
    } catch (error) {
      translateDatabaseError(error, 'findUserByEmail');
    }
  }

  public async findUserByUsername(username: string): Promise<UserAggregate | null> {
    try {
      const rows = await this.db
        .select()
        .from(users)
        .where(eq(users.username, username.toLowerCase()))
        .limit(1);
      return rows[0] ? this.mapUserRow(rows[0]) : null;
    } catch (error) {
      translateDatabaseError(error, 'findUserByUsername');
    }
  }

  public async createUser(input: CreateUserInput): Promise<UserAggregate> {
    try {
      const rows = await this.db
        .insert(users)
        .values({
          email: input.email.toLowerCase(),
          username: input.username.toLowerCase(),
          displayName: input.displayName,
          passwordHash: input.passwordHash,
          role: input.role,
          emailVerified: input.emailVerified,
          tokenVersion: 1,
        })
        .returning();
      return this.mapUserRow(rows[0]);
    } catch (error) {
      translateDatabaseError(error, 'createUser');
    }
  }

  public async updateLoginFailure(
    userId: string,
    failedLoginAttempts: number,
    lockedUntil: Date | null,
  ): Promise<void> {
    try {
      await this.db
        .update(users)
        .set({
          failedLoginAttempts,
          lockedUntil,
          version: sql`${users.version} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
    } catch (error) {
      translateDatabaseError(error, 'updateLoginFailure');
    }
  }

  public async updateLoginSuccess(userId: string, lastLoginAt: Date): Promise<void> {
    try {
      await this.db
        .update(users)
        .set({
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt,
          version: sql`${users.version} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
    } catch (error) {
      translateDatabaseError(error, 'updateLoginSuccess');
    }
  }

  public async updatePasswordAndRotateSession(params: {
    userId: string;
    expectedUserVersion: number;
    newPasswordHash: string;
    nextTokenVersion: number;
    changedAt: Date;
    newSession: CreateSessionInput;
  }): Promise<UserAggregate> {
    try {
      return await this.db.transaction(async (tx) => {
        const updatedUsers = await tx
          .update(users)
          .set({
            passwordHash: params.newPasswordHash,
            tokenVersion: params.nextTokenVersion,
            passwordChangedAt: params.changedAt,
            version: sql`${users.version} + 1`,
            updatedAt: params.changedAt,
          })
          .where(
            and(
              eq(users.id, params.userId),
              eq(users.version, params.expectedUserVersion),
            ),
          )
          .returning();

        if (!updatedUsers[0]) {
          const current = await tx
            .select({ version: users.version })
            .from(users)
            .where(eq(users.id, params.userId))
            .limit(1);

          if (!current[0]) {
            throw new NotFoundDomainException(
              ErrorCode.RESOURCE_NOT_FOUND,
              'User account was not found.',
            );
          }

          throw new OptimisticConcurrencyException({
            entity: 'User',
            entityId: params.userId,
            expectedVersion: params.expectedUserVersion,
            currentVersion: current[0].version,
          });
        }

        // Revoke all prior device sessions so stolen tokens cannot survive password rotation
        await tx
          .update(authSessions)
          .set({
            isRevoked: true,
            revokedReason: 'PASSWORD_CHANGED',
            version: sql`${authSessions.version} + 1`,
          })
          .where(
            and(
              eq(authSessions.userId, params.userId),
              eq(authSessions.isRevoked, false),
            ),
          );

        await tx.insert(authSessions).values({
          id: params.newSession.id,
          userId: params.newSession.userId,
          familyId: params.newSession.familyId,
          refreshTokenHash: params.newSession.refreshTokenHash,
          userAgent: params.newSession.userAgent,
          ipAddress: params.newSession.ipAddress,
          expiresAt: params.newSession.expiresAt,
        });

        return this.mapUserRow(updatedUsers[0]);
      });
    } catch (error) {
      if (
        error instanceof NotFoundDomainException ||
        error instanceof OptimisticConcurrencyException
      ) {
        throw error;
      }
      translateDatabaseError(error, 'updatePasswordAndRotateSession');
    }
  }

  public async bumpTokenVersionAndRevokeAllSessions(
    userId: string,
    reason: string,
  ): Promise<{ revokedCount: number; tokenVersion: number }> {
    try {
      return await this.db.transaction(async (tx) => {
        const updatedUser = await tx
          .update(users)
          .set({
            tokenVersion: sql`${users.tokenVersion} + 1`,
            version: sql`${users.version} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId))
          .returning({ tokenVersion: users.tokenVersion });

        if (!updatedUser[0]) {
          throw new NotFoundDomainException(
            ErrorCode.RESOURCE_NOT_FOUND,
            'User account was not found.',
          );
        }

        const revoked = await tx
          .update(authSessions)
          .set({
            isRevoked: true,
            revokedReason: reason,
            version: sql`${authSessions.version} + 1`,
          })
          .where(
            and(eq(authSessions.userId, userId), eq(authSessions.isRevoked, false)),
          )
          .returning({ id: authSessions.id });

        return {
          revokedCount: revoked.length,
          tokenVersion: updatedUser[0].tokenVersion,
        };
      });
    } catch (error) {
      if (error instanceof NotFoundDomainException) {
        throw error;
      }
      translateDatabaseError(error, 'bumpTokenVersionAndRevokeAllSessions');
    }
  }

  public async bootstrapInitialAdmin(userId: string): Promise<UserAggregate> {
    try {
      return await this.db.transaction(async (tx) => {
        const existingAdmins = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.role, UserRole.ADMIN))
          .limit(1);

        if (existingAdmins.length > 0) {
          throw new ConflictDomainException(
            ErrorCode.AUTH_ADMIN_ALREADY_INITIALIZED,
            'An administrator account has already been initialized for this workspace.',
          );
        }

        const updated = await tx
          .update(users)
          .set({
            role: UserRole.ADMIN,
            version: sql`${users.version} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId))
          .returning();

        if (!updated[0]) {
          throw new NotFoundDomainException(
            ErrorCode.RESOURCE_NOT_FOUND,
            'User account was not found.',
          );
        }

        return this.mapUserRow(updated[0]);
      });
    } catch (error) {
      if (
        error instanceof ConflictDomainException ||
        error instanceof NotFoundDomainException
      ) {
        throw error;
      }
      translateDatabaseError(error, 'bootstrapInitialAdmin');
    }
  }

  public async updateUserRole(
    userId: string,
    role: UserRole,
    expectedVersion?: number,
  ): Promise<UserAggregate> {
    try {
      const condition =
        expectedVersion !== undefined
          ? and(eq(users.id, userId), eq(users.version, expectedVersion))
          : eq(users.id, userId);

      const rows = await this.db
        .update(users)
        .set({
          role,
          tokenVersion: sql`${users.tokenVersion} + 1`,
          version: sql`${users.version} + 1`,
          updatedAt: new Date(),
        })
        .where(condition)
        .returning();

      if (!rows[0]) {
        const current = await this.db
          .select({ version: users.version })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);

        if (!current[0]) {
          throw new NotFoundDomainException(
            ErrorCode.RESOURCE_NOT_FOUND,
            'Target user account was not found.',
          );
        }

        throw new OptimisticConcurrencyException({
          entity: 'User',
          entityId: userId,
          expectedVersion: expectedVersion ?? 0,
          currentVersion: current[0].version,
        });
      }
      return this.mapUserRow(rows[0]);
    } catch (error) {
      if (
        error instanceof NotFoundDomainException ||
        error instanceof OptimisticConcurrencyException
      ) {
        throw error;
      }
      translateDatabaseError(error, 'updateUserRole');
    }
  }

  public async createSession(input: CreateSessionInput): Promise<AuthSessionRecord> {
    try {
      const rows = await this.db
        .insert(authSessions)
        .values({
          id: input.id,
          userId: input.userId,
          familyId: input.familyId,
          refreshTokenHash: input.refreshTokenHash,
          userAgent: input.userAgent,
          ipAddress: input.ipAddress,
          expiresAt: input.expiresAt,
        })
        .returning();
      return rows[0];
    } catch (error) {
      translateDatabaseError(error, 'createSession');
    }
  }

  public async findSessionById(sessionId: string): Promise<AuthSessionRecord | null> {
    try {
      const rows = await this.db
        .select()
        .from(authSessions)
        .where(eq(authSessions.id, sessionId))
        .limit(1);
      return rows[0] ?? null;
    } catch (error) {
      translateDatabaseError(error, 'findSessionById');
    }
  }

  public async findSessionByRefreshHash(
    refreshTokenHash: string,
  ): Promise<AuthSessionRecord | null> {
    try {
      const rows = await this.db
        .select()
        .from(authSessions)
        .where(eq(authSessions.refreshTokenHash, refreshTokenHash))
        .limit(1);
      return rows[0] ?? null;
    } catch (error) {
      translateDatabaseError(error, 'findSessionByRefreshHash');
    }
  }

  public async rotateSession(params: {
    previousSessionId: string;
    expectedSessionVersion: number;
    newSession: CreateSessionInput;
  }): Promise<AuthSessionRecord> {
    try {
      return await this.db.transaction(async (tx) => {
        // Optimistic concurrency guard: guarantees only ONE concurrent refresh request wins
        const updatedOld = await tx
          .update(authSessions)
          .set({
            isRevoked: true,
            revokedReason: 'ROTATED',
            replacedBySessionId: params.newSession.id,
            lastUsedAt: new Date(),
            version: sql`${authSessions.version} + 1`,
          })
          .where(
            and(
              eq(authSessions.id, params.previousSessionId),
              eq(authSessions.version, params.expectedSessionVersion),
              eq(authSessions.isRevoked, false),
            ),
          )
          .returning({ id: authSessions.id });

        if (!updatedOld[0]) {
          const current = await tx
            .select({ version: authSessions.version })
            .from(authSessions)
            .where(eq(authSessions.id, params.previousSessionId))
            .limit(1);

          throw new OptimisticConcurrencyException({
            entity: 'AuthSession',
            entityId: params.previousSessionId,
            expectedVersion: params.expectedSessionVersion,
            currentVersion: current[0]?.version ?? null,
          });
        }

        const inserted = await tx
          .insert(authSessions)
          .values({
            id: params.newSession.id,
            userId: params.newSession.userId,
            familyId: params.newSession.familyId,
            refreshTokenHash: params.newSession.refreshTokenHash,
            userAgent: params.newSession.userAgent,
            ipAddress: params.newSession.ipAddress,
            expiresAt: params.newSession.expiresAt,
          })
          .returning();

        return inserted[0];
      });
    } catch (error) {
      if (error instanceof OptimisticConcurrencyException) {
        throw error;
      }
      translateDatabaseError(error, 'rotateSession');
    }
  }

  public async revokeSession(sessionId: string, reason: string): Promise<void> {
    try {
      await this.db
        .update(authSessions)
        .set({
          isRevoked: true,
          revokedReason: reason,
          version: sql`${authSessions.version} + 1`,
        })
        .where(eq(authSessions.id, sessionId));
    } catch (error) {
      translateDatabaseError(error, 'revokeSession');
    }
  }

  public async revokeTokenFamily(familyId: string, reason: string): Promise<number> {
    try {
      const rows = await this.db
        .update(authSessions)
        .set({
          isRevoked: true,
          revokedReason: reason,
          version: sql`${authSessions.version} + 1`,
        })
        .where(
          and(
            eq(authSessions.familyId, familyId),
            eq(authSessions.isRevoked, false),
          ),
        )
        .returning({ id: authSessions.id });
      return rows.length;
    } catch (error) {
      translateDatabaseError(error, 'revokeTokenFamily');
    }
  }

  public async listUserSessions(userId: string): Promise<AuthSessionRecord[]> {
    try {
      return await this.db
        .select()
        .from(authSessions)
        .where(eq(authSessions.userId, userId))
        .orderBy(desc(authSessions.createdAt))
        .limit(20);
    } catch (error) {
      translateDatabaseError(error, 'listUserSessions');
    }
  }

  public async recordAuditLog(input: RecordAuditLogInput): Promise<void> {
    try {
      await this.db.insert(authAuditLogs).values({
        userId: input.userId,
        eventType: input.eventType,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        metadata: input.metadata ?? {},
      });
    } catch (error) {
      console.error('[AuthAuditLog] Failed to persist audit log:', error);
    }
  }

  public async listAuditLogs(options: {
    userId?: string;
    limit?: number;
  }): Promise<AuthAuditLogRecord[]> {
    try {
      if (options.userId) {
        return await this.db
          .select()
          .from(authAuditLogs)
          .where(eq(authAuditLogs.userId, options.userId))
          .orderBy(desc(authAuditLogs.createdAt))
          .limit(options.limit ?? 30);
      }

      return await this.db
        .select()
        .from(authAuditLogs)
        .orderBy(desc(authAuditLogs.createdAt))
        .limit(options.limit ?? 30);
    } catch (error) {
      translateDatabaseError(error, 'listAuditLogs');
    }
  }
}
