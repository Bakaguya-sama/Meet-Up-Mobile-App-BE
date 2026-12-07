import { createHash } from 'node:crypto';
import { preferenceTransaction } from '../../../../infrastructure/database/typeorm/preference-transaction';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RecommendationRunEntity } from '../persistence/typeorm/entities/recommendation-run.typeorm-entity';
import { RecommendationPlaceEntity } from '../persistence/typeorm/entities/recommendation-place.typeorm-entity';
import {
  RecommendationVotingReader,
  type VotingRecommendationRun,
  type RecommendationDecisionFeedback,
} from '../../application/public/recommendation-voting-reader';
import {
  LEGACY_TEMPORAL_PROVIDER_OPTIONS_VERSION,
  RECOMMENDATION_RUN_TIMEOUT_MS,
} from '../../domain/recommendation-run';

@Injectable()
export class TypeOrmRecommendationVotingReader extends RecommendationVotingReader {
  constructor(
    @InjectRepository(RecommendationRunEntity)
    private readonly runs: Repository<RecommendationRunEntity>,
    @InjectRepository(RecommendationPlaceEntity)
    private readonly places: Repository<RecommendationPlaceEntity>,
  ) {
    super();
  }

  async recordDecision(input: RecommendationDecisionFeedback): Promise<void> {
    const manager = preferenceTransaction.getStore();
    if (!manager)
      throw new Error(
        'Recommendation decision requires an active meetup transaction',
      );
    const payload = {
      eventId: input.eventId,
      runId: input.runId,
      meetupParticipantId: input.meetupParticipantId,
      eventType: input.eventType,
      canonicalCandidateKey: input.canonicalCandidateKey,
      fromCanonicalCandidateKey: input.fromCanonicalCandidateKey ?? null,
      occurredAt: input.occurredAt.toISOString(),
    };
    await manager.query(
      `INSERT INTO recommendation_feedback_events
              (event_id, run_id, meetup_participant_id, event_type,
               canonical_candidate_key, from_canonical_candidate_key,
               payload_hash, occurred_at, metadata, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '{}'::jsonb, NOW())`,
      [
        input.eventId,
        input.runId,
        input.meetupParticipantId,
        input.eventType,
        input.canonicalCandidateKey,
        input.fromCanonicalCandidateKey ?? null,
        createHash('sha256').update(JSON.stringify(payload)).digest('hex'),
        input.occurredAt,
      ],
    );
  }

  async settleBeforeNewCollection(
    meetupId: string,
    runId: string,
    now: Date,
  ): Promise<boolean> {
    const manager = preferenceTransaction.getStore();
    if (!manager)
      throw new Error('Run recovery requires an active meetup transaction');
    const runs = manager.getRepository(RecommendationRunEntity);
    const run = await runs.findOneBy({ id: runId, meetupId });
    if (run?.status !== 'RUNNING') return true;
    if (now.getTime() - run.createdAt.getTime() < RECOMMENDATION_RUN_TIMEOUT_MS)
      return false;
    const result = await runs.update(
      { id: runId, meetupId, status: 'RUNNING' },
      {
        status: 'FAILED',
        failureCode: 'RECOMMENDATION_RUN_TIMEOUT',
        completedAt: now,
      },
    );
    return result.affected === 1;
  }

  async getDisplayedRun(
    meetupId: string,
    runId: string,
  ): Promise<VotingRecommendationRun | null> {
    const manager = preferenceTransaction.getStore();
    const runs = manager?.getRepository(RecommendationRunEntity) ?? this.runs;
    const places =
      manager?.getRepository(RecommendationPlaceEntity) ?? this.places;
    const run = await runs.findOne({
      lock: manager ? { mode: 'pessimistic_read' } : undefined,
      where: {
        id: runId.toLowerCase(),
        meetupId: meetupId.toLowerCase(),
        status: 'COMPLETED',
      },
    });
    if (!run || !run.effectiveK) return null;
    const candidates = await places.find({
      where: { runId: run.id },
      order: { rank: 'ASC' },
      take: run.effectiveK,
      select: {
        id: true,
        canonicalCandidateKey: true,
        rank: true,
        maxEtaSeconds: true,
        groupUtility: true,
      },
    });
    return {
      meetupId: run.meetupId,
      runId: run.id,
      scheduledAtSnapshot: run.scheduledAtSnapshot,
      scheduleRevisionSnapshot: run.scheduleRevisionSnapshot,
      collectionCycleSnapshot: run.collectionCycleSnapshot,
      preferenceFingerprint: run.preferenceFingerprint,
      preferenceRound: run.preferenceRound,
      membershipKey: run.roundPreferenceSnapshot?.membershipKey,
      isStale:
        !run.preferenceFingerprint ||
        run.providerRequestOptionsVersion ===
          LEGACY_TEMPORAL_PROVIDER_OPTIONS_VERSION,
      candidates: candidates.map((candidate) => ({
        recommendationPlaceId: candidate.id,
        canonicalCandidateKey: candidate.canonicalCandidateKey,
        rank: candidate.rank,
        maxEtaSeconds: candidate.maxEtaSeconds,
        groupUtility: candidate.groupUtility,
      })),
    };
  }
}
