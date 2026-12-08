import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Database } from '../../../../db/index.ts';
import {
  communities,
  communityMemberships,
  users,
} from '../../../../db/schema.ts';
import { DRIZZLE_DB } from '../../../shared/database/shared-core.module.ts';
import {
  NotFoundDomainException,
  OptimisticConcurrencyException,
} from '../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../shared/errors/error-codes.ts';
import { translateDatabaseError } from '../../../shared/errors/pg-error.translator.ts';
import type {
  CommunityView,
  CreateCommunityInput,
  ICommunitiesRepository,
  UpdateCommunityInput,
} from '../domain/community.repository.port.ts';

@Injectable()
export class DrizzleCommunitiesRepository implements ICommunitiesRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  public async listAll(viewerUserId?: string): Promise<CommunityView[]> {
    try {
      const rows = await this.db
        .select({
          id: communities.id,
          slug: communities.slug,
          title: communities.title,
          description: communities.description,
          creatorId: communities.creatorId,
          creatorUsername: users.username,
          memberCount: communities.memberCount,
          version: communities.version,
          createdAt: communities.createdAt,
        })
        .from(communities)
        .innerJoin(users, eq(communities.creatorId, users.id))
        .orderBy(desc(communities.memberCount), desc(communities.createdAt));

      let joinedIds = new Set<string>();
      if (viewerUserId) {
        const memberships = await this.db
          .select({ communityId: communityMemberships.communityId })
          .from(communityMemberships)
          .where(eq(communityMemberships.userId, viewerUserId));
        joinedIds = new Set(memberships.map((m) => m.communityId));
      }

      return rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description,
        creatorId: row.creatorId,
        creatorUsername: row.creatorUsername,
        memberCount: row.memberCount,
        version: row.version,
        isJoined: joinedIds.has(row.id),
        createdAt: row.createdAt.toISOString(),
      }));
    } catch (error) {
      translateDatabaseError(error, 'communities.listAll');
    }
  }

  public async findBySlug(
    slug: string,
    viewerUserId?: string,
  ): Promise<CommunityView | null> {
    try {
      const rows = await this.db
        .select({
          id: communities.id,
          slug: communities.slug,
          title: communities.title,
          description: communities.description,
          creatorId: communities.creatorId,
          creatorUsername: users.username,
          memberCount: communities.memberCount,
          version: communities.version,
          createdAt: communities.createdAt,
        })
        .from(communities)
        .innerJoin(users, eq(communities.creatorId, users.id))
        .where(eq(communities.slug, slug.toLowerCase()))
        .limit(1);

      const row = rows[0];
      if (!row) {
        return null;
      }

      let isJoined = false;
      if (viewerUserId) {
        const membership = await this.db
          .select({ id: communityMemberships.id })
          .from(communityMemberships)
          .where(
            and(
              eq(communityMemberships.communityId, row.id),
              eq(communityMemberships.userId, viewerUserId),
            ),
          )
          .limit(1);
        isJoined = membership.length > 0;
      }

      return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description,
        creatorId: row.creatorId,
        creatorUsername: row.creatorUsername,
        memberCount: row.memberCount,
        version: row.version,
        isJoined,
        createdAt: row.createdAt.toISOString(),
      };
    } catch (error) {
      translateDatabaseError(error, 'communities.findBySlug');
    }
  }

  public async findById(
    id: string,
  ): Promise<{ id: string; slug: string; creatorId: string } | null> {
    try {
      const rows = await this.db
        .select({
          id: communities.id,
          slug: communities.slug,
          creatorId: communities.creatorId,
        })
        .from(communities)
        .where(eq(communities.id, id))
        .limit(1);
      return rows[0] ?? null;
    } catch (error) {
      translateDatabaseError(error, 'communities.findById');
    }
  }

  public async create(input: CreateCommunityInput): Promise<CommunityView> {
    try {
      return await this.db.transaction(async (tx) => {
        const createdRows = await tx
          .insert(communities)
          .values({
            slug: input.slug.toLowerCase(),
            title: input.title,
            description: input.description,
            creatorId: input.creatorId,
            memberCount: 1,
          })
          .returning();

        const created = createdRows[0];

        await tx.insert(communityMemberships).values({
          communityId: created.id,
          userId: input.creatorId,
          role: 'MODERATOR',
        });

        const creatorRows = await tx
          .select({ username: users.username })
          .from(users)
          .where(eq(users.id, input.creatorId))
          .limit(1);

        return {
          id: created.id,
          slug: created.slug,
          title: created.title,
          description: created.description,
          creatorId: created.creatorId,
          creatorUsername: creatorRows[0]?.username ?? 'unknown',
          memberCount: created.memberCount,
          version: created.version,
          isJoined: true,
          createdAt: created.createdAt.toISOString(),
        };
      });
    } catch (error) {
      translateDatabaseError(error, 'communities.create');
    }
  }

  public async updateWithOcc(
    input: UpdateCommunityInput,
    viewerUserId?: string,
  ): Promise<CommunityView> {
    try {
      const updated = await this.db
        .update(communities)
        .set({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          version: sql`${communities.version} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(communities.id, input.communityId),
            eq(communities.version, input.expectedVersion),
          ),
        )
        .returning({ slug: communities.slug });

      if (!updated[0]) {
        const current = await this.db
          .select({ version: communities.version })
          .from(communities)
          .where(eq(communities.id, input.communityId))
          .limit(1);

        if (!current[0]) {
          throw new NotFoundDomainException(
            ErrorCode.COMMUNITY_NOT_FOUND,
            'Community was not found.',
          );
        }

        throw new OptimisticConcurrencyException({
          entity: 'Community',
          entityId: input.communityId,
          expectedVersion: input.expectedVersion,
          currentVersion: current[0].version,
        });
      }

      const hydrated = await this.findBySlug(updated[0].slug, viewerUserId);
      return hydrated!;
    } catch (error) {
      if (
        error instanceof NotFoundDomainException ||
        error instanceof OptimisticConcurrencyException
      ) {
        throw error;
      }
      translateDatabaseError(error, 'communities.updateWithOcc');
    }
  }

  public async toggleMembership(
    communityId: string,
    userId: string,
  ): Promise<{ joined: boolean; memberCount: number }> {
    try {
      return await this.db.transaction(async (tx) => {
        const communityRows = await tx
          .select({ id: communities.id })
          .from(communities)
          .where(eq(communities.id, communityId))
          .limit(1);

        if (!communityRows[0]) {
          throw new NotFoundDomainException(
            ErrorCode.COMMUNITY_NOT_FOUND,
            'Community does not exist.',
          );
        }

        const existing = await tx
          .select({ id: communityMemberships.id })
          .from(communityMemberships)
          .where(
            and(
              eq(communityMemberships.communityId, communityId),
              eq(communityMemberships.userId, userId),
            ),
          )
          .limit(1);

        if (existing[0]) {
          await tx
            .delete(communityMemberships)
            .where(eq(communityMemberships.id, existing[0].id));
          const updated = await tx
            .update(communities)
            .set({
              memberCount: sql`GREATEST(0, ${communities.memberCount} - 1)`,
              updatedAt: new Date(),
            })
            .where(eq(communities.id, communityId))
            .returning({ memberCount: communities.memberCount });
          return { joined: false, memberCount: updated[0].memberCount };
        }

        await tx.insert(communityMemberships).values({
          communityId,
          userId,
          role: 'MEMBER',
        });

        const updated = await tx
          .update(communities)
          .set({
            memberCount: sql`${communities.memberCount} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(communities.id, communityId))
          .returning({ memberCount: communities.memberCount });

        return { joined: true, memberCount: updated[0].memberCount };
      });
    } catch (error) {
      if (error instanceof NotFoundDomainException) {
        throw error;
      }
      translateDatabaseError(error, 'communities.toggleMembership');
    }
  }
}
