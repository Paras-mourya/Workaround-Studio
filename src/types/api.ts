export interface ApiMeta {
  requestId: string;
  timestamp: string;
  durationMs: number;
}

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta: ApiMeta;
}

export interface ProblemDetailError {
  field?: string;
  message: string;
  code?: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail: string;
  instance: string;
  requestId: string;
  timestamp: string;
  errors?: ProblemDetailError[];
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: 'USER' | 'MODERATOR' | 'ADMIN';
  status: 'ACTIVE' | 'SUSPENDED';
  emailVerified: boolean;
  tokenVersion: number;
  karma: number;
  passwordChangedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  version: number;
  activeSessionId?: string;
}

export interface AuthTokenPayload {
  user: UserProfile;
  tokens: {
    accessToken: string;
    refreshToken: string;
    tokenType: 'Bearer';
    expiresIn: number;
  };
  sessionId: string;
}

export interface SessionView {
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

export interface AuditLogItem {
  id: string;
  userId: string | null;
  eventType: string;
  ipAddress: string;
  userAgent: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface CommunityItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  creatorId: string;
  creatorUsername: string;
  memberCount: number;
  isJoined: boolean;
  version: number;
  createdAt: string;
}

export interface PostItem {
  id: string;
  communityId: string;
  communitySlug: string;
  communityTitle: string;
  authorId: string;
  authorUsername: string;
  title: string;
  body: string;
  linkUrl: string | null;
  score: number;
  commentCount: number;
  isLocked: boolean;
  viewerVote: -1 | 0 | 1;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CommentNodeItem {
  id: string;
  postId: string;
  authorId: string;
  authorUsername: string;
  parentId: string | null;
  body: string;
  score: number;
  viewerVote: -1 | 0 | 1;
  version: number;
  createdAt: string;
  updatedAt: string;
  replies: CommentNodeItem[];
}

export interface ArchitectureBlueprint {
  architectureStyle: string;
  framework: string;
  apiPrefix: string;
  boundedContexts: Array<{
    name: string;
    path: string;
    layers: string[];
    responsibilities: string[];
    endpoints: Array<{
      method: string;
      path: string;
      auth: string;
      summary: string;
    }>;
  }>;
  platformCapabilities?: {
    responseCompression: {
      middleware: string;
      encodings: string[];
      thresholdBytes: number;
      headers: string[];
    };
    optimisticConcurrency: {
      utility: string;
      protectedTables: string[];
      mechanism: string;
      httpHeaders: string[];
      conflictStatus: string;
    };
  };
  centralErrorHandling: {
    standard: string;
    filter: string;
    pgTranslator: string;
    validationPipe: string;
    errorCodes: string[];
  };
}
