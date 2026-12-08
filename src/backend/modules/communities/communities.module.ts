import { Module } from '@nestjs/common';
import { CommunitiesService } from './application/communities.service.ts';
import { COMMUNITIES_REPOSITORY } from './domain/community.repository.port.ts';
import { DrizzleCommunitiesRepository } from './infrastructure/drizzle-communities.repository.ts';
import { CommunitiesController } from './presentation/communities.controller.ts';

@Module({
  controllers: [CommunitiesController],
  providers: [
    {
      provide: COMMUNITIES_REPOSITORY,
      useClass: DrizzleCommunitiesRepository,
    },
    CommunitiesService,
  ],
  exports: [COMMUNITIES_REPOSITORY, CommunitiesService],
})
export class CommunitiesModule {}
