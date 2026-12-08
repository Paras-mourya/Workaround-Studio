import { Inject, Injectable } from '@nestjs/common';
import {
  ConflictDomainException,
  ForbiddenDomainException,
  NotFoundDomainException,
} from '../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../shared/errors/error-codes.ts';
import { UserRole } from '../../auth/domain/enums/user-role.enum.ts';
import type { AuthenticatedPrincipal } from '../../auth/presentation/decorators/auth.decorators.ts';
import {
  COMMUNITIES_REPOSITORY,
  type CommunityView,
  type ICommunitiesRepository,
} from '../domain/community.repository.port.ts';
import type { CreateCommunityDto, UpdateCommunityDto } from './community.dto.ts';

@Injectable()
export class CommunitiesService {
  constructor(
    @Inject(COMMUNITIES_REPOSITORY)
    private readonly repo: ICommunitiesRepository,
  ) {}

  public listCommunities(viewerUserId?: string): Promise<CommunityView[]> {
    return this.repo.listAll(viewerUserId);
  }

  public async getCommunityBySlug(
    slug: string,
    viewerUserId?: string,
  ): Promise<CommunityView> {
    const community = await this.repo.findBySlug(slug, viewerUserId);
    if (!community) {
      throw new NotFoundDomainException(
        ErrorCode.COMMUNITY_NOT_FOUND,
        `Community r/${slug} was not found.`,
      );
    }
    return community;
  }

  public async createCommunity(
    dto: CreateCommunityDto,
    creatorId: string,
  ): Promise<CommunityView> {
    const existing = await this.repo.findBySlug(dto.slug);
    if (existing) {
      throw new ConflictDomainException(
        ErrorCode.COMMUNITY_SLUG_TAKEN,
        `Community r/${dto.slug} already exists.`,
      );
    }
    return this.repo.create({
      slug: dto.slug,
      title: dto.title,
      description: dto.description,
      creatorId,
    });
  }

  public async updateCommunity(
    slug: string,
    dto: UpdateCommunityDto,
    expectedVersion: number,
    actor: AuthenticatedPrincipal,
  ): Promise<CommunityView> {
    const community = await this.repo.findBySlug(slug);
    if (!community) {
      throw new NotFoundDomainException(
        ErrorCode.COMMUNITY_NOT_FOUND,
        `Community r/${slug} was not found.`,
      );
    }

    const isCreator = community.creatorId === actor.userId;
    const isAdmin = actor.role === UserRole.ADMIN;
    if (!isCreator && !isAdmin) {
      throw new ForbiddenDomainException(
        ErrorCode.RESOURCE_FORBIDDEN,
        'Only the community creator or an administrator may edit community details.',
      );
    }

    return this.repo.updateWithOcc(
      {
        communityId: community.id,
        expectedVersion,
        title: dto.title,
        description: dto.description,
      },
      actor.userId,
    );
  }

  public async toggleJoin(slug: string, userId: string) {
    const community = await this.repo.findBySlug(slug);
    if (!community) {
      throw new NotFoundDomainException(
        ErrorCode.COMMUNITY_NOT_FOUND,
        `Community r/${slug} was not found.`,
      );
    }
    return this.repo.toggleMembership(community.id, userId);
  }
}
