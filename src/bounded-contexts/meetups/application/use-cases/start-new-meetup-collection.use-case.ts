import { assertRecommendationMode } from '../../domain/value-objects/selected-place';
import { createHash, randomUUID } from 'node:crypto';
import type { RecommendationVotingReader } from '../../../recommendations/application/public/recommendation-voting-reader';
import { MeetupError } from '../../domain/errors/meetup.error';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';

export class StartNewMeetupCollectionUseCase {
  constructor(
    private readonly store: MeetupStorePort,
    private readonly recommendations: RecommendationVotingReader,
    private readonly enabled: boolean,
  ) {}

  async execute(
    actorId: string,
    meetupId: string,
    input: {
      expectedScheduleRevision: number;
      options: string[];
      preferenceDeadlineAt: string;
      requestId: string;
    },
  ) {
    actorId = actorId.toLowerCase();
    meetupId = meetupId.toLowerCase();
    const options = input.options
      .map((value) => new Date(value).toISOString())
      .sort();
    const deadlineAt = new Date(input.preferenceDeadlineAt);
    const requestId = input.requestId.toLowerCase();
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          expectedScheduleRevision: input.expectedScheduleRevision,
          options,
          preferenceDeadlineAt: deadlineAt.toISOString(),
        }),
      )
      .digest('hex');
    const pollId = randomUUID();
    let replay:
      { pollId: string; collectionCycle: number; deadlineAt: Date } | undefined;
    const state = await this.store.updateLocked(
      meetupId,
      async (meetup, context) => {
        meetup.assertOrganizer(actorId);
        assertRecommendationMode(meetup.snapshot().placeSelectionMode);
        const previous = await context.findCollectionStart(requestId);
        if (previous) {
          if (previous.requestHash !== requestHash) {
            throw new MeetupError(
              'IDEMPOTENCY_KEY_REUSED',
              'This key already started a different collection',
            );
          }
          replay = previous;
          return false;
        }
        if (!this.enabled)
          throw new MeetupError(
            'MEETUP_TIME_POLL_UNAVAILABLE',
            'Time poll creation is unavailable',
          );
        const active = meetup.snapshot().activeRecommendationRunId;
        const now = new Date();
        meetup.startNewCollection(
          actorId,
          input.expectedScheduleRevision,
          {
            id: pollId,
            deadlineAt,
            options: options.map((value) => ({
              id: randomUUID(),
              scheduledAt: new Date(value),
            })),
            collectionStart: { requestId, requestHash },
          },
          now,
        );
        if (
          active &&
          !(await this.recommendations.settleBeforeNewCollection(
            meetupId,
            active,
            now,
          ))
        ) {
          throw new MeetupError(
            'RECOMMENDATION_RUN_IN_PROGRESS',
            'Wait for the current recommendation run',
          );
        }
      },
    );
    return {
      meetupId,
      timePollId: replay?.pollId ?? pollId,
      collectionCycle: replay?.collectionCycle ?? state.collectionCycle!,
      preferenceDeadlineAt: (replay?.deadlineAt ?? deadlineAt).toISOString(),
    };
  }
}
