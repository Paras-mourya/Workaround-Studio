import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../../../../db/index.ts';
import { communities, posts, users, votes } from '../../../../db/schema.ts';
import { DRIZZLE_DB } from '../../../shared/database/shared-core.module.ts';
import {
  NotFoundDomainException,
  OptimisticConcurrencyException,
} from '../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../shared/errors/error-codes.ts';
import { translateDatabaseError } from '../../../shared/errors/pg-error.translator.ts';
import type {
  IPostsRepository,
  PostSortMode,
  PostView,
  UpdatePostOccInput,
} from '../domain/post.repository.port.ts';

@Injectable()
export class DrizzlePostsRepository implements IPostsRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  public async listFeed(params: {
    communitySlug?: string;
    sort: PostSortMode;
    limit: number;
    viewerUserId?: string;
  }): Promise<PostView[]> {
    try {
      const orderClause =
        params.sort === 'top'
          ? [desc(posts.score), desc(posts.createdAt)]
          : params.sort === 'new'
            ? [desc(posts.createdAt)]
            : [
                desc(
                  sql`(${posts.score} + ${posts.commentCount} * 0.5) / POWER(EXTRACT(EPOCH FROM (NOW() - ${posts.createdAt})) / 3600 + 2, 1.4)`,
                ),
                desc(posts.createdAt),
              ];

      const baseQuery = this.db
        .select({
          id: posts.id,
          communityId: posts.communityId,
          communitySlug: communities.slug,
          communityTitle: communities.title,
          authorId: posts.authorId,
          authorUsername: users.username,
          title: posts.title,
          body: posts.body,
          linkUrl: posts.linkUrl,
          score: posts.score,
          commentCount: posts.commentCount,
          isLocked: posts.isLocked,
          version: posts.version,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
        })
        .from(posts)
        .innerJoin(communities, eq(posts.communityId, communities.id))
        .innerJoin(users, eq(posts.authorId, users.id));

      const rows = params.communitySlug
        ? await baseQuery
            .where(eq(communities.slug, params.communitySlug.toLowerCase()))
            .orderBy(...orderClause)
            .limit(params.limit)
        : await baseQuery.orderBy(...orderClause).limit(params.limit);

      const voteMap = await this.loadViewerVotes(
        rows.map((r) => r.id),
        params.viewerUserId,
      );

      return rows.map((row) => ({
        id: row.id,
        communityId: row.communityId,
        communitySlug: row.communitySlug,
        communityTitle: row.communityTitle,
        authorId: row.authorId,
        authorUsername: row.authorUsername,
        title: row.title,
        body: row.body,
        linkUrl: row.linkUrl,
        score: row.score,
        commentCount: row.commentCount,
        isLocked: row.isLocked,
        version: row.version,
        viewerVote: voteMap.get(row.id) ?? 0,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }));
    } catch (error) {
      translateDatabaseError(error, 'posts.listFeed');
    }
  }

  public async findById(
    postId: string,
    viewerUserId?: string,
  ): Promise<PostView | null> {
    try {
      const rows = await this.db
        .select({
          id: posts.id,
          communityId: posts.communityId,
          communitySlug: communities.slug,
          communityTitle: communities.title,
          authorId: posts.authorId,
          authorUsername: users.username,
          title: posts.title,
          body: posts.body,
          linkUrl: posts.linkUrl,
          score: posts.score,
          commentCount: posts.commentCount,
          isLocked: posts.isLocked,
          version: posts.version,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
        })
        .from(posts)
        .innerJoin(communities, eq(posts.communityId, communities.id))
        .innerJoin(users, eq(posts.authorId, users.id))
        .where(eq(posts.id, postId))
        .limit(1);

      const row = rows[0];
      if (!row) {
        return null;
      }

      const voteMap = await this.loadViewerVotes([row.id], viewerUserId);

      return {
        id: row.id,
        communityId: row.communityId,
        communitySlug: row.communitySlug,
        communityTitle: row.communityTitle,
        authorId: row.authorId,
        authorUsername: row.authorUsername,
        title: row.title,
        body: row.body,
        linkUrl: row.linkUrl,
        score: row.score,
        commentCount: row.commentCount,
        isLocked: row.isLocked,
        version: row.version,
        viewerVote: voteMap.get(row.id) ?? 0,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    } catch (error) {
      translateDatabaseError(error, 'posts.findById');
    }
  }

  public async create(input: {
    communityId: string;
    authorId: string;
    title: string;
    body: string;
    linkUrl: string | null;
  }): Promise<PostView> {
    try {
      const createdId = await this.db.transaction(async (tx) => {
        const inserted = await tx
          .insert(posts)
          .values({
            communityId: input.communityId,
            authorId: input.authorId,
            title: input.title,
            body: input.body,
            linkUrl: input.linkUrl,
            score: 1,
          })
          .returning({ id: posts.id });

        const postId = inserted[0].id;

        await tx.insert(votes).values({
          userId: input.authorId,
          targetType: 'POST',
          targetId: postId,
          value: 1,
        });

        await tx
          .update(users)
          .set({ karma: sql`${users.karma} + 1` })
          .where(eq(users.id, input.authorId));

        return postId;
      });

      const hydrated = await this.findById(createdId, input.authorId);
      return hydrated!;
    } catch (error) {
      translateDatabaseError(error, 'posts.create');
    }
  }

  public async updateWithOcc(
    input: UpdatePostOccInput,
    viewerUserId?: string,
  ): Promise<PostView> {
    try {
      const updated = await this.db
        .update(posts)
        .set({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          ...(input.linkUrl !== undefined ? { linkUrl: input.linkUrl } : {}),
          ...(input.isLocked !== undefined ? { isLocked: input.isLocked } : {}),
          version: sql`${posts.version} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(posts.id, input.postId),
            eq(posts.version, input.expectedVersion),
          ),
        )
        .returning({ id: posts.id });

      if (!updated[0]) {
        const current = await this.db
          .select({ version: posts.version })
          .from(posts)
          .where(eq(posts.id, input.postId))
          .limit(1);

        if (!current[0]) {
          throw new NotFoundDomainException(
            ErrorCode.POST_NOT_FOUND,
            'Post was not found.',
          );
        }

        throw new OptimisticConcurrencyException({
          entity: 'Post',
          entityId: input.postId,
          expectedVersion: input.expectedVersion,
          currentVersion: current[0].version,
        });
      }

      const hydrated = await this.findById(input.postId, viewerUserId);
      return hydrated!;
    } catch (error) {
      if (
        error instanceof NotFoundDomainException ||
        error instanceof OptimisticConcurrencyException
      ) {
        throw error;
      }
      translateDatabaseError(error, 'posts.updateWithOcc');
    }
  }

  public async deleteById(postId: string): Promise<void> {
    try {
      await this.db.delete(posts).where(eq(posts.id, postId));
    } catch (error) {
      translateDatabaseError(error, 'posts.deleteById');
    }
  }

  private async loadViewerVotes(
    postIds: string[],
    viewerUserId?: string,
  ): Promise<Map<string, -1 | 0 | 1>> {
    const map = new Map<string, -1 | 0 | 1>();
    if (!viewerUserId || postIds.length === 0) {
      return map;
    }

    const userVotes = await this.db
      .select({ targetId: votes.targetId, value: votes.value })
      .from(votes)
      .where(
        and(
          eq(votes.userId, viewerUserId),
          eq(votes.targetType, 'POST'),
          inArray(votes.targetId, postIds),
        ),
      );

    for (const v of userVotes) {
      map.set(v.targetId, v.value === 1 ? 1 : v.value === -1 ? -1 : 0);
    }
    return map;
  }
}
