import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Injectable,
  Module,
  Post,
  UseGuards,
} from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../../db/index.ts';
import { comments, posts, users, votes } from '../../../db/schema.ts';
import { DRIZZLE_DB } from '../../shared/database/shared-core.module.ts';
import { NotFoundDomainException } from '../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../shared/errors/error-codes.ts';
import { translateDatabaseError } from '../../shared/errors/pg-error.translator.ts';
import { ZodValidationPipe } from '../../shared/http/zod-validation.pipe.ts';
import {
  type AuthenticatedPrincipal,
  CurrentUser,
} from '../auth/presentation/decorators/auth.decorators.ts';
import { JwtAuthGuard } from '../auth/presentation/guards/jwt-auth.guard.ts';

export const castVoteSchema = z.object({
  targetType: z.enum(['POST', 'COMMENT']),
  targetId: z.string().uuid('targetId must be a valid UUID.'),
  value: z.union([z.literal(1), z.literal(-1)]),
});

export type CastVoteDto = z.infer<typeof castVoteSchema>;

@Injectable()
export class VotesService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  public async castVote(
    dto: CastVoteDto,
    userId: string,
  ): Promise<{
    targetType: 'POST' | 'COMMENT';
    targetId: string;
    viewerVote: -1 | 0 | 1;
    score: number;
  }> {
    try {
      return await this.db.transaction(async (tx) => {
        let authorId: string;
        if (dto.targetType === 'POST') {
          const target = await tx
            .select({ id: posts.id, authorId: posts.authorId })
            .from(posts)
            .where(eq(posts.id, dto.targetId))
            .limit(1);
          if (!target[0]) {
            throw new NotFoundDomainException(
              ErrorCode.POST_NOT_FOUND,
              'Target post was not found.',
            );
          }
          authorId = target[0].authorId;
        } else {
          const target = await tx
            .select({ id: comments.id, authorId: comments.authorId })
            .from(comments)
            .where(eq(comments.id, dto.targetId))
            .limit(1);
          if (!target[0]) {
            throw new NotFoundDomainException(
              ErrorCode.COMMENT_NOT_FOUND,
              'Target comment was not found.',
            );
          }
          authorId = target[0].authorId;
        }

        const existingRows = await tx
          .select()
          .from(votes)
          .where(
            and(
              eq(votes.userId, userId),
              eq(votes.targetType, dto.targetType),
              eq(votes.targetId, dto.targetId),
            ),
          )
          .limit(1);

        const existing = existingRows[0];
        let delta = 0;
        let nextVote: -1 | 0 | 1 = dto.value;

        if (!existing) {
          await tx.insert(votes).values({
            userId,
            targetType: dto.targetType,
            targetId: dto.targetId,
            value: dto.value,
          });
          delta = dto.value;
        } else if (existing.value === dto.value) {
          // Clicking the same vote toggles it off
          await tx.delete(votes).where(eq(votes.id, existing.id));
          delta = -dto.value;
          nextVote = 0;
        } else {
          // Switching upvote <-> downvote flips score by +/-2
          await tx
            .update(votes)
            .set({ value: dto.value })
            .where(eq(votes.id, existing.id));
          delta = dto.value - existing.value;
        }

        let updatedScore = 0;
        if (dto.targetType === 'POST') {
          const updated = await tx
            .update(posts)
            .set({ score: sql`${posts.score} + ${delta}` })
            .where(eq(posts.id, dto.targetId))
            .returning({ score: posts.score });
          updatedScore = updated[0].score;
        } else {
          const updated = await tx
            .update(comments)
            .set({ score: sql`${comments.score} + ${delta}` })
            .where(eq(comments.id, dto.targetId))
            .returning({ score: comments.score });
          updatedScore = updated[0].score;
        }

        if (delta !== 0) {
          await tx
            .update(users)
            .set({ karma: sql`${users.karma} + ${delta}` })
            .where(eq(users.id, authorId));
        }

        return {
          targetType: dto.targetType,
          targetId: dto.targetId,
          viewerVote: nextVote,
          score: updatedScore,
        };
      });
    } catch (error) {
      if (error instanceof NotFoundDomainException) {
        throw error;
      }
      translateDatabaseError(error, 'votes.castVote');
    }
  }
}

@Controller('votes')
export class VotesController {
  constructor(@Inject(VotesService) private readonly votesService: VotesService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  public cast(
    @Body(new ZodValidationPipe(castVoteSchema)) dto: CastVoteDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.votesService.castVote(dto, user.userId);
  }
}

@Module({
  controllers: [VotesController],
  providers: [VotesService],
  exports: [VotesService],
})
export class VotesModule {}
