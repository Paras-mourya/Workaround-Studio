import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ArchitectureModule } from './modules/architecture/architecture.module.ts';
import { AuthModule } from './modules/auth/auth.module.ts';
import { CommentsModule } from './modules/comments/comments.module.ts';
import { CommunitiesModule } from './modules/communities/communities.module.ts';
import { PostsModule } from './modules/posts/posts.module.ts';
import { VotesModule } from './modules/votes/votes.module.ts';
import { SharedCoreModule } from './shared/database/shared-core.module.ts';
import { CentralExceptionFilter } from './shared/http/central-exception.filter.ts';
import { RequestContextInterceptor } from './shared/http/request-context.interceptor.ts';

@Module({
  imports: [
    SharedCoreModule,
    AuthModule,
    CommunitiesModule,
    PostsModule,
    CommentsModule,
    VotesModule,
    ArchitectureModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: CentralExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestContextInterceptor,
    },
  ],
})
export class AppModule {}
