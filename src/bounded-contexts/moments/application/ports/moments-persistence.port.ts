export const MOMENTS_PERSISTENCE = Symbol('MOMENTS_PERSISTENCE');

/** Transactional persistence boundary for the Moments context. */
export interface MomentsQueryPort {
  query(sql: string, parameters?: unknown[]): Promise<unknown>;
}

export interface MomentsPersistencePort extends MomentsQueryPort {
  transaction<T>(work: (manager: MomentsQueryPort) => Promise<T>): Promise<T>;
}
