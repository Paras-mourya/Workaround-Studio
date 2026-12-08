import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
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
import { CommunitiesService } from '../application/communities.service.ts';
import {
  type CreateCommunityDto,
  createCommunitySchema,
  type UpdateCommunityDto,
  updateCommunitySchema,
} from '../application/community.dto.ts';

@Controller('communities')
export class CommunitiesController {
  constructor(
    @Inject(CommunitiesService)
    private readonly communitiesService: CommunitiesService,
  ) {}

  @Get()
  @UseGuards(OptionalAuthGuard)
  public list(@CurrentUser() user?: AuthenticatedPrincipal) {
    return this.communitiesService.listCommunities(user?.userId);
  }

  @Get(':slug')
  @UseGuards(OptionalAuthGuard)
  public async getBySlug(
    @Param('slug') slug: string,
    @Res({ passthrough: true }) res: Response,
    @CurrentUser() user?: AuthenticatedPrincipal,
  ) {
    const community = await this.communitiesService.getCommunityBySlug(
      slug,
      user?.userId,
    );
    res.setHeader('ETag', formatEntityEtag(community.version));
    return community;
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  public async create(
    @Body(new ZodValidationPipe(createCommunitySchema)) dto: CreateCommunityDto,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Res({ passthrough: true }) res: Response,
  ) {
    const created = await this.communitiesService.createCommunity(dto, user.userId);
    res.setHeader('ETag', formatEntityEtag(created.version));
    return created;
  }

  @Patch(':slug')
  @UseGuards(JwtAuthGuard)
  public async update(
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(updateCommunitySchema)) dto: UpdateCommunityDto,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const expectedVersion = resolveExpectedVersion(
      dto.expectedVersion,
      req.headers['if-match'],
    );
    const updated = await this.communitiesService.updateCommunity(
      slug,
      dto,
      expectedVersion,
      user,
    );
    res.setHeader('ETag', formatEntityEtag(updated.version));
    return updated;
  }

  @Post(':slug/membership')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  public toggleMembership(
    @Param('slug') slug: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.communitiesService.toggleJoin(slug, user.userId);
  }
}
