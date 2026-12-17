export const MOMENTS_PERSISTENCE = Symbol('MOMENTS_PERSISTENCE');
import type { IntegrationEvent } from '../../../../shared-kernel/application/integration-event.contract';
import type { OutboxPort } from '../../../../shared-kernel/application/outbox.port';

/** Transactional persistence boundary for the Moments context. */
export interface MomentsQueryPort {
  query(sql: string, parameters?: unknown[]): Promise<unknown>;
  addOutbox(
    event: IntegrationEvent,
    delivery: Parameters<OutboxPort['add']>[1],
  ): Promise<void>;
}

export interface MomentsPersistencePort extends Pick<
  MomentsQueryPort,
  'query'
> {
  transaction<T>(work: (manager: MomentsQueryPort) => Promise<T>): Promise<T>;
}
