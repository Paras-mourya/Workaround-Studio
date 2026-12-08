import { Injectable, Logger } from '@nestjs/common';
import type { DomainEvent } from './entity.base.ts';

export type DomainEventHandler<T extends DomainEvent = DomainEvent> = (
  event: T,
) => Promise<void> | void;

@Injectable()
export class DomainEventBus {
  private readonly logger = new Logger(DomainEventBus.name);
  private readonly handlers = new Map<string, DomainEventHandler[]>();

  public subscribe(eventName: string, handler: DomainEventHandler): void {
    const existing = this.handlers.get(eventName) ?? [];
    existing.push(handler);
    this.handlers.set(eventName, existing);
  }

  public async publish(events: ReadonlyArray<DomainEvent>): Promise<void> {
    for (const event of events) {
      const listeners = this.handlers.get(event.eventName) ?? [];
      for (const listener of listeners) {
        try {
          await listener(event);
        } catch (err) {
          this.logger.error(
            `Domain event handler failed for ${event.eventName}`,
            err instanceof Error ? err.stack : String(err),
          );
        }
      }
    }
  }
}
