import { Module } from '@nestjs/common';
import { CommunitiesModule } from '../communities/communities.module.ts';
import { PostsService } from './application/posts.service.ts';
import { POSTS_REPOSITORY } from './domain/post.repository.port.ts';
import { DrizzlePostsRepository } from './infrastructure/drizzle-posts.repository.ts';
import { PostsController } from './presentation/posts.controller.ts';

@Module({
  imports: [CommunitiesModule],
  controllers: [PostsController],
  providers: [
    {
      provide: POSTS_REPOSITORY,
      useClass: DrizzlePostsRepository,
    },
    PostsService,
  ],
  exports: [POSTS_REPOSITORY, PostsService],
})
export class PostsModule {}
