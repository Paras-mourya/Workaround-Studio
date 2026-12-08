import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../../../db/index.ts';
import { comments, posts, users, votes } from '../../../../db/schema.ts';
import { DRIZZLE_DB } from '../../../shared/database/shared-core.module.ts';
import {
  DomainRuleException,
  ForbiddenDomainException,
  NotFoundDomainException,
  OptimisticConcurrencyException,
} from '../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../shared/errors/error-codes.ts';
import { translateDatabaseError } from '../../../shared/errors/pg-error.translator.ts';
import { UserRole } from '../../auth/domain/enums/user-role.enum.ts';
import type { AuthenticatedPrincipal } from '../../auth/presentation/decorators/auth.decorators.ts';

export const createCommentSchema = z.object({
  body: z.string().trim().min(2, 'Comment cannot be empty.').max(4000),
  parentId: z.string().uuid('parentId must be a valid UUID.').nullable().optional(),
});

export const updateCommentSchema = z.object({
  body: z.string().trim().min(2, 'Comment cannot be empty.').max(4000),
  expectedVersion: z.number().int().min(1).optional(),
});

export type CreateCommentDto = z.infer<typeof createCommentSchema>;
export type UpdateCommentDto = z.infer<typeof updateCommentSchema>;

export interface CommentNode {
  id: string;
  postId: string;
  authorId: string;
  authorUsername: string;
  parentId: string | null;
  body: string;
  score: number;
  version: number;
  viewerVote: -1 | 0 | 1;
  createdAt: string;
  updatedAt: string;
  replies: CommentNode[];
}

@Injectable()
export class CommentsService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  public async listThreadedByPost(
    postId: string,
    viewerUserId?: string,
  ): Promise<CommentNode[]> {
    try {
      const postRows = await this.db
        .select({ id: posts.id })
        .from(posts)
        .where(eq(posts.id, postId))
        .limit(1);

      if (!postRows[0]) {
        throw new NotFoundDomainException(
          ErrorCode.POST_NOT_FOUND,
          'Post was not found.',
        );
      }

      const rows = await this.db
        .select({
          id: comments.id,
          postId: comments.postId,
          authorId: comments.authorId,
          authorUsername: users.username,
          parentId: comments.parentId,
          body: comments.body,
          score: comments.score,
          version: comments.version,
          createdAt: comments.createdAt,
          updatedAt: comments.updatedAt,
        })
        .from(comments)
        .innerJoin(users, eq(comments.authorId, users.id))
        .where(eq(comments.postId, postId))
        .orderBy(asc(comments.createdAt));

      const voteMap = new Map<string, -1 | 0 | 1>();
      if (viewerUserId && rows.length > 0) {
        const userVotes = await this.db
          .select({ targetId: votes.targetId, value: votes.value })
          .from(votes)
          .where(
            and(
              eq(votes.userId, viewerUserId),
              eq(votes.targetType, 'COMMENT'),
              inArray(
                votes.targetId,
                rows.map((r) => r.id),
              ),
            ),
          );
        for (const v of userVotes) {
          voteMap.set(v.targetId, v.value === 1 ? 1 : v.value === -1 ? -1 : 0);
        }
      }

      const nodeMap = new Map<string, CommentNode>();
      const roots: CommentNode[] = [];

      for (const row of rows) {
        nodeMap.set(row.id, {
          id: row.id,
          postId: row.postId,
          authorId: row.authorId,
          authorUsername: row.authorUsername,
          parentId: row.parentId,
          body: row.body,
          score: row.score,
          version: row.version,
          viewerVote: voteMap.get(row.id) ?? 0,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          replies: [],
        });
      }

      for (const node of nodeMap.values()) {
        if (node.parentId && nodeMap.has(node.parentId)) {
          nodeMap.get(node.parentId)!.replies.push(node);
        } else {
          roots.push(node);
        }
      }

      return roots;
    } catch (error) {
      if (error instanceof NotFoundDomainException) {
        throw error;
      }
      translateDatabaseError(error, 'comments.listThreadedByPost');
    }
  }

  public async createComment(
    postId: string,
    dto: CreateCommentDto,
    authorId: string,
  ): Promise<CommentNode> {
    try {
      const postRows = await this.db
        .select({ id: posts.id, isLocked: posts.isLocked })
        .from(posts)
        .where(eq(posts.id, postId))
        .limit(1);

      if (!postRows[0]) {
        throw new NotFoundDomainException(
          ErrorCode.POST_NOT_FOUND,
          'Post was not found.',
        );
      }

      if (postRows[0].isLocked) {
        throw new DomainRuleException(
          ErrorCode.POST_LOCKED,
          'Comments are locked on this post.',
        );
      }

      if (dto.parentId) {
        const parentRows = await this.db
          .select({ id: comments.id, postId: comments.postId })
          .from(comments)
          .where(eq(comments.id, dto.parentId))
          .limit(1);
        if (!parentRows[0] || parentRows[0].postId !== postId) {
          throw new NotFoundDomainException(
            ErrorCode.COMMENT_NOT_FOUND,
            'Parent comment does not exist on this post.',
          );
        }
      }

      return await this.db.transaction(async (tx) => {
        const inserted = await tx
          .insert(comments)
          .values({
            postId,
            authorId,
            parentId: dto.parentId ?? null,
            body: dto.body,
            score: 1,
          })
          .returning();

        const created = inserted[0];

        await tx
          .update(posts)
          .set({
            commentCount: sql`${posts.commentCount} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(posts.id, postId));

        await tx.insert(votes).values({
          userId: authorId,
          targetType: 'COMMENT',
          targetId: created.id,
          value: 1,
        });

        const authorRows = await tx
          .select({ username: users.username })
          .from(users)
          .where(eq(users.id, authorId))
          .limit(1);

        return {
          id: created.id,
          postId: created.postId,
          authorId: created.authorId,
          authorUsername: authorRows[0]?.username ?? 'unknown',
          parentId: created.parentId,
          body: created.body,
          score: created.score,
          version: created.version,
          viewerVote: 1,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
          replies: [],
        };
      });
    } catch (error) {
      if (
        error instanceof NotFoundDomainException ||
        error instanceof DomainRuleException
      ) {
        throw error;
      }
      translateDatabaseError(error, 'comments.createComment');
    }
  }

  public async updateComment(
    commentId: string,
    dto: UpdateCommentDto,
    expectedVersion: number,
    actor: AuthenticatedPrincipal,
  ): Promise<CommentNode> {
    try {
      const existingRows = await this.db
        .select({
          id: comments.id,
          postId: comments.postId,
          authorId: comments.authorId,
          version: comments.version,
        })
        .from(comments)
        .where(eq(comments.id, commentId))
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new NotFoundDomainException(
          ErrorCode.COMMENT_NOT_FOUND,
          'Comment was not found.',
        );
      }

      const isOwner = existing.authorId === actor.userId;
      const isPrivileged =
        actor.role === UserRole.ADMIN || actor.role === UserRole.MODERATOR;

      if (!isOwner && !isPrivileged) {
        throw new ForbiddenDomainException(
          ErrorCode.RESOURCE_FORBIDDEN,
          'Only the comment author or a moderator may edit this comment.',
        );
      }

      const updatedRows = await this.db
        .update(comments)
        .set({
          body: dto.body,
          version: sql`${comments.version} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(comments.id, commentId),
            eq(comments.version, expectedVersion),
          ),
        )
        .returning();

      if (!updatedRows[0]) {
        const current = await this.db
          .select({ version: comments.version })
          .from(comments)
          .where(eq(comments.id, commentId))
          .limit(1);

        throw new OptimisticConcurrencyException({
          entity: 'Comment',
          entityId: commentId,
          expectedVersion,
          currentVersion: current[0]?.version ?? null,
        });
      }

      const updated = updatedRows[0];
      const authorRows = await this.db
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, updated.authorId))
        .limit(1);

      return {
        id: updated.id,
        postId: updated.postId,
        authorId: updated.authorId,
        authorUsername: authorRows[0]?.username ?? 'unknown',
        parentId: updated.parentId,
        body: updated.body,
        score: updated.score,
        version: updated.version,
        viewerVote: 0,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
        replies: [],
      };
    } catch (error) {
      if (
        error instanceof NotFoundDomainException ||
        error instanceof ForbiddenDomainException ||
        error instanceof OptimisticConcurrencyException
      ) {
        throw error;
      }
      translateDatabaseError(error, 'comments.updateComment');
    }
  }

  public async deleteComment(
    commentId: string,
    actor: AuthenticatedPrincipal,
  ): Promise<{ deleted: boolean; commentId: string }> {
    try {
      const rows = await this.db
        .select({
          id: comments.id,
          postId: comments.postId,
          authorId: comments.authorId,
        })
        .from(comments)
        .where(eq(comments.id, commentId))
        .limit(1);

      const comment = rows[0];
      if (!comment) {
        throw new NotFoundDomainException(
          ErrorCode.COMMENT_NOT_FOUND,
          'Comment was not found.',
        );
      }

      const isOwner = comment.authorId === actor.userId;
      const isPrivileged =
        actor.role === UserRole.ADMIN || actor.role === UserRole.MODERATOR;

      if (!isOwner && !isPrivileged) {
        throw new ForbiddenDomainException(
          ErrorCode.RESOURCE_FORBIDDEN,
          'Only the comment author or a moderator may delete this comment.',
        );
      }

      await this.db.transaction(async (tx) => {
        await tx.delete(comments).where(eq(comments.id, commentId));
        await tx
          .update(posts)
          .set({
            commentCount: sql`GREATEST(0, ${posts.commentCount} - 1)`,
            updatedAt: new Date(),
          })
          .where(eq(posts.id, comment.postId));
      });

      return { deleted: true, commentId };
    } catch (error) {
      if (
        error instanceof NotFoundDomainException ||
        error instanceof ForbiddenDomainException
      ) {
        throw error;
      }
      translateDatabaseError(error, 'comments.deleteComment');
    }
  }
}
