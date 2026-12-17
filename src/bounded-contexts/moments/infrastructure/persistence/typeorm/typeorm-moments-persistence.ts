import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TypeOrmTransactionalOutbox } from '../../../../../infrastructure/outbox/persistence/typeorm-outbox.port';
import type {
  MomentsPersistencePort,
  MomentsQueryPort,
} from '../../../application/ports/moments-persistence.port';

@Injectable()
export class TypeOrmMomentsPersistence implements MomentsPersistencePort {
  constructor(private readonly dataSource: DataSource) {}

  query(sql: string, parameters?: unknown[]): Promise<unknown> {
    return this.dataSource.query(sql, parameters);
  }

  transaction<T>(work: (manager: MomentsQueryPort) => Promise<T>): Promise<T> {
    return this.dataSource.transaction((manager) =>
      work({
        query: (sql, parameters) => manager.query(sql, parameters),
        addOutbox: (event, delivery) =>
          new TypeOrmTransactionalOutbox(manager).add(event, delivery),
      }),
    );
  }
}
