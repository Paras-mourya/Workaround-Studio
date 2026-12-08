import { AggregateRoot } from '../../../../shared/domain/entity.base.ts';
import {
  AccountStatus,
  ROLE_WEIGHT,
  UserRole,
} from '../enums/user-role.enum.ts';

export interface UserProps {
  email: string;
  username: string;
  displayName: string;
  passwordHash: string | null;
  role: UserRole;
  status: AccountStatus;
  emailVerified: boolean;
  tokenVersion: number;
  karma: number;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  passwordChangedAt: Date | null;
  lastLoginAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicUserProfile {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: UserRole;
  status: AccountStatus;
  emailVerified: boolean;
  tokenVersion: number;
  version: number;
  karma: number;
  passwordChangedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export class UserAggregate extends AggregateRoot<UserProps> {
  private constructor(id: string, props: UserProps) {
    super(id, props);
  }

  public static rehydrate(id: string, props: UserProps): UserAggregate {
    return new UserAggregate(id, props);
  }

  public get email(): string {
    return this.props.email;
  }

  public get username(): string {
    return this.props.username;
  }

  public get displayName(): string {
    return this.props.displayName;
  }

  public get passwordHash(): string | null {
    return this.props.passwordHash;
  }

  public get role(): UserRole {
    return this.props.role;
  }

  public get status(): AccountStatus {
    return this.props.status;
  }

  public get emailVerified(): boolean {
    return this.props.emailVerified;
  }

  public get tokenVersion(): number {
    return this.props.tokenVersion;
  }

  public get version(): number {
    return this.props.version;
  }

  public get karma(): number {
    return this.props.karma;
  }

  public get failedLoginAttempts(): number {
    return this.props.failedLoginAttempts;
  }

  public get lockedUntil(): Date | null {
    return this.props.lockedUntil;
  }

  public isSuspended(): boolean {
    return this.props.status === AccountStatus.SUSPENDED;
  }

  public isLocked(now: Date = new Date()): boolean {
    return (
      this.props.lockedUntil !== null &&
      this.props.lockedUntil.getTime() > now.getTime()
    );
  }

  public hasMinimumRole(requiredRole: UserRole): boolean {
    return ROLE_WEIGHT[this.props.role] >= ROLE_WEIGHT[requiredRole];
  }

  public recordFailedLogin(now: Date = new Date()): {
    failedLoginAttempts: number;
    lockedUntil: Date | null;
    justLocked: boolean;
  } {
    const nextAttempts = this.props.failedLoginAttempts + 1;
    const justLocked = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
    const lockedUntil = justLocked
      ? new Date(now.getTime() + LOCKOUT_DURATION_MS)
      : this.props.lockedUntil;

    this.props.failedLoginAttempts = nextAttempts;
    this.props.lockedUntil = lockedUntil;
    this.props.updatedAt = now;

    if (justLocked && lockedUntil) {
      this.addDomainEvent({
        eventName: 'auth.account_locked',
        occurredAt: now,
        aggregateId: this._id,
        payload: {
          email: this.props.email,
          attempts: nextAttempts,
          lockedUntil: lockedUntil.toISOString(),
        },
      });
    }

    return { failedLoginAttempts: nextAttempts, lockedUntil, justLocked };
  }

  public recordSuccessfulLogin(now: Date = new Date()): void {
    this.props.failedLoginAttempts = 0;
    this.props.lockedUntil = null;
    this.props.lastLoginAt = now;
    this.props.updatedAt = now;

    this.addDomainEvent({
      eventName: 'auth.user_logged_in',
      occurredAt: now,
      aggregateId: this._id,
      payload: {
        email: this.props.email,
        username: this.props.username,
      },
    });
  }

  public recordPasswordChanged(now: Date = new Date()): number {
    this.props.tokenVersion += 1;
    this.props.passwordChangedAt = now;
    this.props.updatedAt = now;

    this.addDomainEvent({
      eventName: 'auth.password_changed',
      occurredAt: now,
      aggregateId: this._id,
      payload: {
        tokenVersion: this.props.tokenVersion,
      },
    });

    return this.props.tokenVersion;
  }

  public toPublicProfile(): PublicUserProfile {
    return {
      id: this._id,
      email: this.props.email,
      username: this.props.username,
      displayName: this.props.displayName,
      role: this.props.role,
      status: this.props.status,
      emailVerified: this.props.emailVerified,
      tokenVersion: this.props.tokenVersion,
      version: this.props.version,
      karma: this.props.karma,
      passwordChangedAt: this.props.passwordChangedAt
        ? this.props.passwordChangedAt.toISOString()
        : null,
      lastLoginAt: this.props.lastLoginAt
        ? this.props.lastLoginAt.toISOString()
        : null,
      createdAt: this.props.createdAt.toISOString(),
    };
  }
}
