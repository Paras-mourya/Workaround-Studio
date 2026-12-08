import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  formatEntityEtag,
  resolveExpectedVersion,
} from '../../shared/database/optimistic-concurrency.ts';
import { ZodValidationPipe } from '../../shared/http/zod-validation.pipe.ts';
import {
  type AuthenticatedPrincipal,
  CurrentUser,
} from '../auth/presentation/decorators/auth.decorators.ts';
import {
  JwtAuthGuard,
  OptionalAuthGuard,
} from '../auth/presentation/guards/jwt-auth.guard.ts';
import {
  CommentsService,
  type CreateCommentDto,
  createCommentSchema,
  type UpdateCommentDto,
  updateCommentSchema,
} from './application/comments.service.ts';

@Controller()
export class CommentsController {
  constructor(
    @Inject(CommentsService) private readonly commentsService: CommentsService,
  ) {}

  @Get('posts/:postId/comments')
  @UseGuards(OptionalAuthGuard)
  public list(
    @Param('postId') postId: string,
    @CurrentUser() user?: AuthenticatedPrincipal,
  ) {
    return this.commentsService.listThreadedByPost(postId, user?.userId);
  }

  @Post('posts/:postId/comments')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  public async create(
    @Param('postId') postId: string,
    @Body(new ZodValidationPipe(createCommentSchema)) dto: CreateCommentDto,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Res({ passthrough: true }) res: Response,
  ) {
    const created = await this.commentsService.createComment(postId, dto, user.userId);
    res.setHeader('ETag', formatEntityEtag(created.version));
    return created;
  }

  @Patch('comments/:commentId')
  @UseGuards(JwtAuthGuard)
  public async update(
    @Param('commentId') commentId: string,
    @Body(new ZodValidationPipe(updateCommentSchema)) dto: UpdateCommentDto,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const expectedVersion = resolveExpectedVersion(
      dto.expectedVersion,
      req.headers['if-match'],
    );
    const updated = await this.commentsService.updateComment(
      commentId,
      dto,
      expectedVersion,
      user,
    );
    res.setHeader('ETag', formatEntityEtag(updated.version));
    return updated;
  }

  @Delete('comments/:commentId')
  @UseGuards(JwtAuthGuard)
  public remove(
    @Param('commentId') commentId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.commentsService.deleteComment(commentId, user);
  }
}

@Module({
  controllers: [CommentsController],
  providers: [CommentsService],
  exports: [CommentsService],
})
export class CommentsModule {}
