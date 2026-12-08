import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  formatEntityEtag,
  resolveExpectedVersion,
} from '../../../shared/database/optimistic-concurrency.ts';
import { ZodValidationPipe } from '../../../shared/http/zod-validation.pipe.ts';
import {
  type AuthenticatedPrincipal,
  CurrentUser,
} from '../../auth/presentation/decorators/auth.decorators.ts';
import {
  JwtAuthGuard,
  OptionalAuthGuard,
} from '../../auth/presentation/guards/jwt-auth.guard.ts';
import {
  type CreatePostDto,
  createPostSchema,
  type FeedQueryDto,
  feedQuerySchema,
  type UpdatePostDto,
  updatePostSchema,
} from '../application/post.dto.ts';
import { PostsService } from '../application/posts.service.ts';

@Controller('posts')
export class PostsController {
  constructor(@Inject(PostsService) private readonly postsService: PostsService) {}

  @Get()
  @UseGuards(OptionalAuthGuard)
  public list(
    @Query(new ZodValidationPipe(feedQuerySchema)) query: FeedQueryDto,
    @CurrentUser() user?: AuthenticatedPrincipal,
  ) {
    return this.postsService.listFeed(query, user?.userId);
  }

  @Get(':postId')
  @UseGuards(OptionalAuthGuard)
  public async detail(
    @Param('postId') postId: string,
    @Res({ passthrough: true }) res: Response,
    @CurrentUser() user?: AuthenticatedPrincipal,
  ) {
    const post = await this.postsService.getPostById(postId, user?.userId);
    res.setHeader('ETag', formatEntityEtag(post.version));
    return post;
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  public async create(
    @Body(new ZodValidationPipe(createPostSchema)) dto: CreatePostDto,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Res({ passthrough: true }) res: Response,
  ) {
    const created = await this.postsService.createPost(dto, user.userId);
    res.setHeader('ETag', formatEntityEtag(created.version));
    return created;
  }

  @Patch(':postId')
  @UseGuards(JwtAuthGuard)
  public async update(
    @Param('postId') postId: string,
    @Body(new ZodValidationPipe(updatePostSchema)) dto: UpdatePostDto,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const expectedVersion = resolveExpectedVersion(
      dto.expectedVersion,
      req.headers['if-match'],
    );
    const updated = await this.postsService.updatePost(
      postId,
      dto,
      expectedVersion,
      user,
    );
    res.setHeader('ETag', formatEntityEtag(updated.version));
    return updated;
  }

  @Delete(':postId')
  @UseGuards(JwtAuthGuard)
  public remove(
    @Param('postId') postId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.postsService.deletePost(postId, user);
  }
}
