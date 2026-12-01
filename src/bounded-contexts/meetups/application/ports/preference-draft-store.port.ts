import type { PreferenceDraftState } from '../../domain/services/preference-draft';

export const PREFERENCE_DRAFT_STORE = Symbol('PREFERENCE_DRAFT_STORE');
export interface PreferenceDraftSession {
  id: string;
  actorId: string;
  meetupId: string;
  createdAt: number;
  expiresAt: number;
  revision: number;
  preferenceRound?: number;
  turns: number;
  clarifications: number;
  baseVersion: string;
  profileVersion: string;
  taxonomyVersion: string;
  mode: 'clarification' | 'proposal' | 'manual_fallback' | 'consumed';
  draft: PreferenceDraftState;
}
export interface PreferenceDraftStore {
  load(id: string): Promise<PreferenceDraftSession | null>;
  acquire(id: string): Promise<string | null>;
  save(session: PreferenceDraftSession, lease: string): Promise<void>;
  release(id: string, lease: string): Promise<void>;
  renew(id: string, lease: string): Promise<boolean>;
  acquireAudio(): Promise<string | null>;
  releaseAudio(lease: string): Promise<void>;
  allowRequest(actorId: string): Promise<boolean>;
  allowAdmission(actorId: string): Promise<boolean>;
  acquireActor(actorId: string): Promise<string | null>;
  releaseActor(actorId: string, lease: string): Promise<void>;
  registerSession(
    actorId: string,
    sessionId: string,
    expiresAt: number,
  ): Promise<boolean>;
}
