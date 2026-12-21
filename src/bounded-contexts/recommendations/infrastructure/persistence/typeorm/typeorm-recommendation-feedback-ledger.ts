import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type {
  RecommendationFeedbackLedger,
  RecordFeedbackInput,
  RecordImpressionInput,
} from '../../../application/ports/recommendation-feedback-ledger.port';
import { RecommendationError } from '../../../domain/recommendation.error';
import { RecommendationFeedbackEventEntity } from './entities/recommendation-feedback-event.typeorm-entity';
import { RecommendationImpressionEntity } from './entities/recommendation-impression.typeorm-entity';

@Injectable()
export class TypeOrmRecommendationFeedbackLedger implements RecommendationFeedbackLedger {
  constructor(private readonly dataSource: DataSource) {}

  async recordImpression(
    actorId: string,
    meetupId: string,
    runId: string,
    input: RecordImpressionInput,
  ) {
    if (!Number.isInteger(input.rank) || input.rank < 1) {
      throw new RecommendationError(
        'INVALID_RECOMMENDATION_REQUEST',
        'Invalid impression rank',
      );
    }
    const payload = { ...input, eventId: input.eventId.toLowerCase() };
    return this.dataSource.transaction(async (manager) => {
      const participant = await findAcceptedParticipant(
        manager,
        actorId,
        meetupId,
        runId,
      );
      await assertCandidate(manager, runId, input.canonicalCandidateKey);
      const normalizedId = input.eventId.toLowerCase();
      const payloadHash = hash(payload);
      const existingByEvent = await manager.findOne(
        RecommendationImpressionEntity,
        {
          where: { eventId: normalizedId },
          lock: { mode: 'pessimistic_read' },
        },
      );
      if (existingByEvent) {
        return equalPayload(
          existingByEvent.payloadHash,
          payloadHash,
          normalizedId,
        );
      }
      const existingBySlot = await manager.findOne(
        RecommendationImpressionEntity,
        {
          where: {
            runId,
            meetupParticipantId: participant.id,
            canonicalCandidateKey: input.canonicalCandidateKey,
          },
          lock: { mode: 'pessimistic_read' },
        },
      );
      if (existingBySlot) {
        return { eventId: existingBySlot.eventId, idempotent: true };
      }
      const inserted = await manager.query<Array<{ event_id: string }>>(
        `INSERT INTO recommendation_impressions
          (event_id, run_id, meetup_participant_id, canonical_candidate_key, rank, payload_hash, shown_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT DO NOTHING
         RETURNING event_id`,
        [
          normalizedId,
          runId,
          participant.id,
          input.canonicalCandidateKey,
          input.rank,
          payloadHash,
          validDate(input.shownAt),
          new Date(),
        ],
      );
      if (inserted.length === 0) {
        const concurrentByEvent = await manager.findOneBy(
          RecommendationImpressionEntity,
          { eventId: normalizedId },
        );
        if (concurrentByEvent) {
          return equalPayload(
            concurrentByEvent.payloadHash,
            payloadHash,
            normalizedId,
          );
        }
        const concurrentBySlot = await manager.findOneBy(
          RecommendationImpressionEntity,
          {
            runId,
            meetupParticipantId: participant.id,
            canonicalCandidateKey: input.canonicalCandidateKey,
          },
        );
        if (concurrentBySlot) {
          return { eventId: concurrentBySlot.eventId, idempotent: true };
        }
        throw new Error('Failed to record recommendation impression');
      }
      return { eventId: normalizedId, idempotent: false };
    });
  }

  async recordFeedback(
    actorId: string,
    meetupId: string,
    runId: string,
    input: RecordFeedbackInput,
  ) {
    const payload = { ...input, eventId: input.eventId.toLowerCase() };
    return this.dataSource.transaction(async (manager) => {
      const participant = await findAcceptedParticipant(
        manager,
        actorId,
        meetupId,
        runId,
      );
      if (input.canonicalCandidateKey) {
        await assertCandidate(manager, runId, input.canonicalCandidateKey);
        if (
          input.eventType !== 'MEETUP_PLACE_SELECTED' &&
          !(await manager.exists(RecommendationImpressionEntity, {
            where: {
              runId,
              meetupParticipantId: participant.id,
              canonicalCandidateKey: input.canonicalCandidateKey,
            },
          }))
        ) {
          throw new RecommendationError(
            'RECOMMENDATION_NOT_SHOWN',
            'Feedback is unknown until this candidate has been shown to the participant',
          );
        }
      }
      if (input.fromCanonicalCandidateKey)
        await assertCandidate(manager, runId, input.fromCanonicalCandidateKey);
      return insertFeedbackEventIdempotently(manager, input.eventId, payload, {
        eventId: input.eventId.toLowerCase(),
        runId,
        meetupParticipantId: participant.id,
        eventType: input.eventType,
        canonicalCandidateKey: input.canonicalCandidateKey ?? null,
        fromCanonicalCandidateKey: input.fromCanonicalCandidateKey ?? null,
        payloadHash: hash(payload),
        occurredAt: validDate(input.occurredAt),
        metadata: {},
        createdAt: new Date(),
      });
    });
  }
}

async function findAcceptedParticipant(
  manager: EntityManager,
  actorId: string,
  meetupId: string,
  runId: string,
) {
  const rows = await manager.query<Array<{ id: string }>>(
    `SELECT participant.id FROM recommendation_runs run
     INNER JOIN meetup_participants participant ON participant.meetup_id = run.meetup_id
     WHERE run.id = $1 AND run.meetup_id = $2 AND participant.user_id = $3 AND participant.status = 'accepted'`,
    [runId, meetupId, actorId.toLowerCase()],
  );
  if (!rows[0])
    throw new RecommendationError(
      'RECOMMENDATION_RUN_FORBIDDEN',
      'Accepted meetup membership is required',
    );
  return rows[0];
}

async function assertCandidate(
  manager: EntityManager,
  runId: string,
  key: string,
) {
  const rows = await manager.query<Array<{ canonical_candidate_key: string }>>(
    'SELECT canonical_candidate_key FROM recommendation_candidates WHERE run_id = $1 AND canonical_candidate_key = $2',
    [runId, key],
  );
  if (!rows[0])
    throw new RecommendationError(
      'RECOMMENDATION_CANDIDATE_NOT_FOUND',
      'Candidate does not belong to this run',
    );
}

async function insertFeedbackEventIdempotently(
  manager: EntityManager,
  eventId: string,
  payload: object,
  values: RecommendationFeedbackEventEntity,
) {
  const normalizedId = eventId.toLowerCase();
  const payloadHash = hash(payload);
  const existing = await manager.findOne(RecommendationFeedbackEventEntity, {
    where: { eventId: normalizedId },
    lock: { mode: 'pessimistic_read' },
  });
  if (existing)
    return equalPayload(existing.payloadHash, payloadHash, normalizedId);
  const inserted = await manager.query<Array<{ event_id: string }>>(
    `INSERT INTO recommendation_feedback_events
      (event_id, run_id, meetup_participant_id, event_type, canonical_candidate_key, from_canonical_candidate_key, payload_hash, occurred_at, metadata, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
     ON CONFLICT (event_id) DO NOTHING
     RETURNING event_id`,
    [
      normalizedId,
      values.runId,
      values.meetupParticipantId,
      values.eventType,
      values.canonicalCandidateKey,
      values.fromCanonicalCandidateKey,
      payloadHash,
      values.occurredAt,
      JSON.stringify(values.metadata),
      values.createdAt,
    ],
  );
  if (inserted.length === 0) {
    const concurrent = await manager.findOneByOrFail(
      RecommendationFeedbackEventEntity,
      { eventId: normalizedId },
    );
    return equalPayload(concurrent.payloadHash, payloadHash, normalizedId);
  }
  return { eventId: normalizedId, idempotent: false };
}

function equalPayload(stored: string, supplied: string, eventId: string) {
  if (stored !== supplied)
    throw new RecommendationError(
      'RECOMMENDATION_EVENT_ID_REUSED',
      'eventId was already used with a different payload',
    );
  return { eventId, idempotent: true };
}
function hash(value: object): string {
  return createHash('sha256')
    .update(JSON.stringify(sort(value)))
    .digest('hex');
}
function sort(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sort);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, child]) => [key, sort(child)]),
    );
  return value;
}
function validDate(value: string): Date {
  const result = new Date(value);
  if (!Number.isFinite(result.getTime()))
    throw new RecommendationError(
      'INVALID_RECOMMENDATION_REQUEST',
      'Invalid event timestamp',
    );
  return result;
}
