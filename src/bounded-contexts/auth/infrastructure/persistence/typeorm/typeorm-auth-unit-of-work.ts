import { preferenceTransaction } from '../../../../../infrastructure/database/typeorm/preference-transaction';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, QueryFailedError } from 'typeorm';
import type {
  AuthTransaction,
  AuthUnitOfWork,
} from '../../../application/ports/auth-unit-of-work.port';
import { AuthError } from '../../../domain/errors/auth.error';
import { TypeOrmUserAccountRepository } from './typeorm-user-account-repository';
import { TypeOrmUserPreferenceRepository } from './typeorm-user-preference-repository';
import { TypeOrmUserSessionRepository } from './typeorm-user-session-repository';
import { TypeOrmOAuthIdentityRepository } from './typeorm-oauth-identity-repository';
import { TypeOrmAuditLogStore } from './typeorm-audit-log-store';

@Injectable()
export class TypeOrmAuthUnitOfWork implements AuthUnitOfWork {
  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly config?: ConfigService,
  ) {}

  async run<T>(work: (transaction: AuthTransaction) => Promise<T>): Promise<T> {
    try {
      const execute = (manager: import('typeorm').EntityManager) =>
        work({
          accounts: new TypeOrmUserAccountRepository(manager),
          sessions: new TypeOrmUserSessionRepository(manager),
          preferences: new TypeOrmUserPreferenceRepository(
            manager,
            this.config?.get<boolean>('recommendationE1.taxonomy') === true,
          ),
          oauthIdentities: new TypeOrmOAuthIdentityRepository(manager),
          auditLogs: new TypeOrmAuditLogStore(manager),
        });
      const existing = preferenceTransaction.getStore();
      return await (existing
        ? execute(existing)
        : this.dataSource.transaction(execute));
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driver = error.driverError as {
          code?: string;
          constraint?: string;
        };
        if (
          driver.code === '23505' &&
          driver.constraint === 'uq_user_accounts_email'
        ) {
          throw new AuthError(
            'EMAIL_ALREADY_EXISTS',
            'Email is already registered',
          );
        }
      }
      throw error;
    }
  }
}
