import { AsyncLocalStorage } from 'node:async_hooks';
import type { EntityManager } from 'typeorm';

/** Shares a decision transaction with the public Auth preference reader. */
export const preferenceTransaction = new AsyncLocalStorage<EntityManager>();
