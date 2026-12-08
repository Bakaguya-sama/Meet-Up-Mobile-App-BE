import { MeetupError } from '../../domain/errors/meetup.error';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';
import { preferenceRoundView } from '../public/meetup-preference-rounds';
import {
  timePollDecision,
  type TimePollDeadlineAdjustments,
} from '../services/time-poll-decision';

export class ClosePreferenceCollectionEarlyUseCase {
  constructor(private readonly store: MeetupStorePort) {}

  async execute(
    actorId: string,
    meetupId: string,
    input: TimePollDeadlineAdjustments & {
      expectedRound: number;
      expectedCollectionCycle?: number;
      optionId?: string;
    },
  ) {
    const { expectedRound, expectedCollectionCycle, optionId, ...deadlines } =
      input;
    if (
      optionId === undefined &&
      (deadlines.invitationDeadlineAt !== undefined ||
        deadlines.voteDeadlineAt !== undefined)
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Deadline adjustments require a time option',
      );
    }
    const decision =
      optionId === undefined
        ? undefined
        : timePollDecision({ optionId, ...deadlines }, expectedRound);
    const state = await this.store.updateLocked(meetupId, (meetup) => {
      meetup.assertOrganizer(actorId.toLowerCase());
      meetup.assertCollectionCycle(expectedCollectionCycle);
      return meetup.closePreferenceCollectionEarly(
        actorId.toLowerCase(),
        expectedRound,
        new Date(),
        decision,
      )
        ? undefined
        : false;
    });
    return {
      ...preferenceRoundView(state),
      ...(decision && {
        scheduledAt: state.scheduledAt?.toISOString(),
        chosenOptionId: state.timePoll?.chosenOptionId,
        timePollClosedAt: state.timePoll?.closedAt?.toISOString(),
      }),
    };
  }
}
