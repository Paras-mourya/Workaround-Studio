export interface AuthSessionRecord {
  id: string;
  userId: string;
  familyId: string;
  refreshTokenHash: string;
  userAgent: string;
  ipAddress: string;
  isRevoked: boolean;
  revokedReason: string | null;
  replacedBySessionId: string | null;
  expiresAt: Date;
  version: number;
  createdAt: Date;
  lastUsedAt: Date;
}

export interface PublicSessionView {
  id: string;
  familyId: string;
  userAgent: string;
  ipAddress: string;
  isRevoked: boolean;
  revokedReason: string | null;
  isCurrent: boolean;
  version: number;
  expiresAt: string;
  createdAt: string;
  lastUsedAt: string;
}

export interface AuthAuditLogRecord {
  id: string;
  userId: string | null;
  eventType: string;
  ipAddress: string;
  userAgent: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export function isSessionActive(session: AuthSessionRecord, now = new Date()): boolean {
  return !session.isRevoked && session.expiresAt.getTime() > now.getTime();
}
