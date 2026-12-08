import { Inject, Injectable } from '@nestjs/common';
import {
  ForbiddenDomainException,
  NotFoundDomainException,
} from '../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../shared/errors/error-codes.ts';
import { UserRole } from '../../auth/domain/enums/user-role.enum.ts';
import type { AuthenticatedPrincipal } from '../../auth/presentation/decorators/auth.decorators.ts';
import {
  COMMUNITIES_REPOSITORY,
  type ICommunitiesRepository,
} from '../../communities/domain/community.repository.port.ts';
import {
  type IPostsRepository,
  POSTS_REPOSITORY,
  type PostView,
} from '../domain/post.repository.port.ts';
import type { CreatePostDto, FeedQueryDto, UpdatePostDto } from './post.dto.ts';

@Injectable()
export class PostsService {
  constructor(
    @Inject(POSTS_REPOSITORY) private readonly postsRepo: IPostsRepository,
    @Inject(COMMUNITIES_REPOSITORY)
    private readonly communitiesRepo: ICommunitiesRepository,
  ) {}

  public listFeed(
    query: FeedQueryDto,
    viewerUserId?: string,
  ): Promise<PostView[]> {
    return this.postsRepo.listFeed({
      communitySlug: query.community,
      sort: query.sort,
      limit: query.limit,
      viewerUserId,
    });
  }

  public async getPostById(
    postId: string,
    viewerUserId?: string,
  ): Promise<PostView> {
    const post = await this.postsRepo.findById(postId, viewerUserId);
    if (!post) {
      throw new NotFoundDomainException(
        ErrorCode.POST_NOT_FOUND,
        'Post was not found.',
      );
    }
    return post;
  }

  public async createPost(
    dto: CreatePostDto,
    authorId: string,
  ): Promise<PostView> {
    const community = await this.communitiesRepo.findBySlug(dto.communitySlug);
    if (!community) {
      throw new NotFoundDomainException(
        ErrorCode.COMMUNITY_NOT_FOUND,
        `Community r/${dto.communitySlug} does not exist.`,
      );
    }

    return this.postsRepo.create({
      communityId: community.id,
      authorId,
      title: dto.title,
      body: dto.body,
      linkUrl: dto.linkUrl && dto.linkUrl.length > 0 ? dto.linkUrl : null,
    });
  }

  public async updatePost(
    postId: string,
    dto: UpdatePostDto,
    expectedVersion: number,
    actor: AuthenticatedPrincipal,
  ): Promise<PostView> {
    const post = await this.postsRepo.findById(postId);
    if (!post) {
      throw new NotFoundDomainException(
        ErrorCode.POST_NOT_FOUND,
        'Post was not found.',
      );
    }

    const isOwner = post.authorId === actor.userId;
    const isPrivileged =
      actor.role === UserRole.ADMIN || actor.role === UserRole.MODERATOR;

    if (!isOwner && !isPrivileged) {
      throw new ForbiddenDomainException(
        ErrorCode.RESOURCE_FORBIDDEN,
        'Only the post author or a moderator may edit this post.',
      );
    }

    if (dto.isLocked !== undefined && !isPrivileged) {
      throw new ForbiddenDomainException(
        ErrorCode.AUTH_INSUFFICIENT_PERMISSIONS,
        'Only moderators or administrators may lock or unlock posts.',
      );
    }

    return this.postsRepo.updateWithOcc(
      {
        postId,
        expectedVersion,
        title: dto.title,
        body: dto.body,
        linkUrl:
          dto.linkUrl === undefined
            ? undefined
            : dto.linkUrl && dto.linkUrl.length > 0
              ? dto.linkUrl
              : null,
        isLocked: dto.isLocked,
      },
      actor.userId,
    );
  }

  public async deletePost(
    postId: string,
    actor: AuthenticatedPrincipal,
  ): Promise<{ deleted: boolean; postId: string }> {
    const post = await this.postsRepo.findById(postId);
    if (!post) {
      throw new NotFoundDomainException(
        ErrorCode.POST_NOT_FOUND,
        'Post was not found.',
      );
    }

    const isOwner = post.authorId === actor.userId;
    const isPrivileged =
      actor.role === UserRole.ADMIN || actor.role === UserRole.MODERATOR;

    if (!isOwner && !isPrivileged) {
      throw new ForbiddenDomainException(
        ErrorCode.RESOURCE_FORBIDDEN,
        'Only the post author or a moderator may delete this post.',
      );
    }

    await this.postsRepo.deleteById(postId);
    return { deleted: true, postId };
  }
}
