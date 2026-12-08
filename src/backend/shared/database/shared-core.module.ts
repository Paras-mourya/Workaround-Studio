import { Global, Module } from '@nestjs/common';
import { db } from '../../../db/index.ts';
import { DomainEventBus } from '../domain/domain-event-bus.ts';

export const DRIZZLE_DB = Symbol('DRIZZLE_DB');

@Global()
@Module({
  providers: [
    {
      provide: DRIZZLE_DB,
      useValue: db,
    },
    DomainEventBus,
  ],
  exports: [DRIZZLE_DB, DomainEventBus],
})
export class SharedCoreModule {}
