import { MeetupError } from '../../domain/errors/meetup.error';
import { toMeetupDetail } from '../dto/meetup-response.dto';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';
import {
  timePollDecision,
  type TimePollDecisionInput,
} from '../services/time-poll-decision';

export class FinalizeTimePollUseCase {
  constructor(private readonly store: MeetupStorePort) {}

  async execute(
    actorId: string,
    meetupId: string,
    input: TimePollDecisionInput,
    expectedCollectionCycle?: number,
  ) {
    actorId = actorId.toLowerCase();
    const decision = timePollDecision(input);
    await this.store.updateLocked(meetupId, (meetup) => {
      meetup.assertOrganizer(actorId);
      meetup.assertCollectionCycle(expectedCollectionCycle);
      return meetup.finalizeTimePoll(actorId, decision, new Date())
        ? undefined
        : false;
    });
    const current = await this.store.findVisible(meetupId, actorId);
    if (!current) throw new MeetupError('MEETUP_NOT_FOUND', 'Meetup not found');
    return toMeetupDetail(current, actorId);
  }
}
