import { Controller, Get, Module } from '@nestjs/common';
import { ErrorCode } from '../../shared/errors/error-codes.ts';

@Controller('architecture')
export class ArchitectureController {
  @Get('blueprint')
  public getBlueprint() {
    return {
      architectureStyle: 'Modular Monolith with Hexagonal Domain-Driven Design (DDD)',
      framework:
        'NestJS + TypeScript + Drizzle ORM + PostgreSQL (Custom Auth · Brotli/Gzip · Database OCC)',
      apiPrefix: '/api/v1',
      boundedContexts: [
        {
          name: 'Auth Context (Custom Zero-Third-Party)',
          path: 'src/backend/modules/auth',
          layers: ['domain', 'application', 'infrastructure', 'presentation'],
          responsibilities: [
            '100% framework-agnostic domain layer: UserAggregate, Email, Username, PasswordPolicy, and hexagonal Ports (IAuthRepository, IPasswordHasher, ITokenProvider)',
            'Versioned OWASP Scrypt password hashing (N=16384, r=8, p=1) with timingSafeEqual and constant-time anti-enumeration defense',
            'Short-lived HS256 JWT Access Tokens (15m) bound to sessionId + tokenVersion for instant global invalidation without Redis',
            'OCC-protected refresh token rotation (WHERE id = ? AND version = ? AND is_revoked = false) preventing concurrent double-minting, plus family-wide reuse detection',
            'OCC-protected password rotation and role transitions (If-Match / expectedVersion on users.version)',
            'Sliding-window RateLimitGuard emitting X-RateLimit-* and Retry-After headers on auth endpoints',
          ],
          endpoints: [
            { method: 'POST', path: '/api/v1/auth/register', auth: 'Public · Rate-Limited', summary: 'Validate PasswordPolicy, Scrypt hash, open token family' },
            { method: 'POST', path: '/api/v1/auth/login', auth: 'Public · Rate-Limited', summary: 'Constant-time credential verification with 5-attempt lockout' },
            { method: 'POST', path: '/api/v1/auth/refresh', auth: 'Public · OCC', summary: 'OCC-guarded refresh rotation; revokes family on token replay' },
            { method: 'POST', path: '/api/v1/auth/password/change', auth: 'Bearer JWT · OCC', summary: 'Verify current password, rotate hash with users.version OCC, revoke prior devices' },
            { method: 'GET', path: '/api/v1/auth/me', auth: 'Bearer JWT · ETag', summary: 'Return authenticated principal profile with ETag: "v<version>"' },
            { method: 'GET', path: '/api/v1/auth/sessions', auth: 'Bearer JWT', summary: 'List device sessions, versions, and rotation lineage' },
            { method: 'DELETE', path: '/api/v1/auth/sessions/:sessionId', auth: 'Bearer JWT', summary: 'Revoke a single device session (owner-enforced)' },
            { method: 'POST', path: '/api/v1/auth/logout', auth: 'Bearer JWT', summary: 'Revoke active session immediately' },
            { method: 'POST', path: '/api/v1/auth/logout-all', auth: 'Bearer JWT', summary: 'Bump tokenVersion and revoke all sessions across all devices' },
            { method: 'POST', path: '/api/v1/auth/bootstrap-admin', auth: 'Bearer JWT', summary: 'One-time atomic initial ADMIN claim when zero admins exist' },
            { method: 'GET', path: '/api/v1/auth/audit-logs', auth: 'Bearer JWT', summary: 'Inspect security audit log (global for ADMIN, scoped for USER)' },
            { method: 'PATCH', path: '/api/v1/auth/users/:userId/role', auth: 'ADMIN · OCC', summary: 'Promote/demote user role with optional If-Match/expectedVersion OCC' },
          ],
        },
        {
          name: 'Communities Context',
          path: 'src/backend/modules/communities',
          layers: ['domain', 'application', 'infrastructure', 'presentation'],
          responsibilities: [
            'Subreddit slug uniqueness and transactional creator moderator assignment',
            'Optimistic concurrency control (communities.version + If-Match / ETag) on community metadata edits',
            'Atomic join/leave membership toggle with memberCount synchronization',
          ],
          endpoints: [
            { method: 'GET', path: '/api/v1/communities', auth: 'Optional', summary: 'List all communities ordered by member count' },
            { method: 'GET', path: '/api/v1/communities/:slug', auth: 'Optional · ETag', summary: 'Fetch community details with ETag: "v<version>"' },
            { method: 'POST', path: '/api/v1/communities', auth: 'Bearer JWT', summary: 'Create new subreddit community' },
            { method: 'PATCH', path: '/api/v1/communities/:slug', auth: 'Creator / Admin · OCC', summary: 'Update community title/description guarded by expectedVersion or If-Match' },
            { method: 'POST', path: '/api/v1/communities/:slug/membership', auth: 'Bearer JWT', summary: 'Join or leave a community' },
          ],
        },
        {
          name: 'Posts Context',
          path: 'src/backend/modules/posts',
          layers: ['domain', 'application', 'infrastructure', 'presentation'],
          responsibilities: [
            'Hot/New/Top feed ranking with personalized viewerVote hydration',
            'Optimistic concurrency control (posts.version + If-Match / ETag) preventing lost edits on concurrent updates',
            'Ownership + Moderator/Admin authorization check on edits, locking, and deletion',
          ],
          endpoints: [
            { method: 'GET', path: '/api/v1/posts?sort=hot&community=', auth: 'Optional', summary: 'Query ranked feed across or within a community' },
            { method: 'GET', path: '/api/v1/posts/:postId', auth: 'Optional · ETag', summary: 'Retrieve single post detail with ETag: "v<version>"' },
            { method: 'POST', path: '/api/v1/posts', auth: 'Bearer JWT', summary: 'Publish post to a community' },
            { method: 'PATCH', path: '/api/v1/posts/:postId', auth: 'Owner / Mod · OCC', summary: 'Edit post title/body/lock state guarded by expectedVersion or If-Match' },
            { method: 'DELETE', path: '/api/v1/posts/:postId', auth: 'Owner / Mod', summary: 'Delete post with ownership enforcement' },
          ],
        },
        {
          name: 'Comments Context',
          path: 'src/backend/modules/comments',
          layers: ['domain', 'application', 'presentation'],
          responsibilities: [
            'Recursive threaded comment tree assembly from flat PostgreSQL rows',
            'Optimistic concurrency control (comments.version + If-Match / ETag) on comment edits',
            'Locked-post domain rule enforcement and atomic post commentCount counters',
          ],
          endpoints: [
            { method: 'GET', path: '/api/v1/posts/:postId/comments', auth: 'Optional', summary: 'Fetch nested comment tree for a post' },
            { method: 'POST', path: '/api/v1/posts/:postId/comments', auth: 'Bearer JWT', summary: 'Add top-level comment or nested reply' },
            { method: 'PATCH', path: '/api/v1/comments/:commentId', auth: 'Owner / Mod · OCC', summary: 'Edit comment body guarded by expectedVersion or If-Match' },
            { method: 'DELETE', path: '/api/v1/comments/:commentId', auth: 'Owner / Mod', summary: 'Delete comment with ownership enforcement' },
          ],
        },
        {
          name: 'Votes Context',
          path: 'src/backend/modules/votes',
          layers: ['application', 'presentation'],
          responsibilities: [
            'Polymorphic upvote/downvote toggle on posts and comments',
            'Single ACID transaction updating vote row, target score, and author karma',
          ],
          endpoints: [
            { method: 'POST', path: '/api/v1/votes', auth: 'Bearer JWT', summary: 'Cast, flip, or toggle off +1 / -1 vote' },
          ],
        },
      ],
      platformCapabilities: {
        responseCompression: {
          middleware: 'src/backend/shared/http/compression.middleware.ts',
          encodings: ['br (Brotli Q4)', 'gzip (Level 6)', 'deflate'],
          thresholdBytes: 512,
          headers: ['Content-Encoding', 'Vary: Accept-Encoding', 'x-no-compression opt-out'],
        },
        optimisticConcurrency: {
          utility: 'src/backend/shared/database/optimistic-concurrency.ts',
          protectedTables: ['users', 'auth_sessions', 'communities', 'posts', 'comments'],
          mechanism: 'Conditional UPDATE ... WHERE id = $1 AND version = $expectedVersion SET version = version + 1',
          httpHeaders: ['ETag: "v<version>"', 'If-Match: "v<version>"'],
          conflictStatus: 'HTTP 409 Conflict (OPTIMISTIC_CONCURRENCY_CONFLICT)',
        },
      },
      centralErrorHandling: {
        standard: 'RFC 7807 Problem Details (application/problem+json)',
        filter: 'src/backend/shared/http/central-exception.filter.ts',
        pgTranslator: 'src/backend/shared/errors/pg-error.translator.ts',
        validationPipe: 'src/backend/shared/http/zod-validation.pipe.ts',
        errorCodes: Object.values(ErrorCode),
      },
    };
  }
}

@Module({
  controllers: [ArchitectureController],
})
export class ArchitectureModule {}
