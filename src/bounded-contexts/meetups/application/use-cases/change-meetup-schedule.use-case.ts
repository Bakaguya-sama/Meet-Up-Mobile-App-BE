import { toMeetupDetail } from '../dto/meetup-response.dto';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';
import type { TimePollDeadlineAdjustments } from '../services/time-poll-decision';
import { MeetupError } from '../../domain/errors/meetup.error';

export class ChangeMeetupScheduleUseCase {
  constructor(private readonly store: MeetupStorePort) {}

  async execute(
    actorId: string,
    meetupId: string,
    input: TimePollDeadlineAdjustments & {
      scheduledAt: Date;
      expectedScheduleRevision: number;
    },
  ) {
    actorId = actorId.toLowerCase();
    meetupId = meetupId.toLowerCase();
    await this.store.updateLocked(meetupId, (meetup) =>
      meetup.changeSchedule(
        actorId,
        input.expectedScheduleRevision,
        input.scheduledAt,
        input,
        new Date(),
      )
        ? undefined
        : false,
    );
    const current = await this.store.findVisible(meetupId, actorId);
    if (!current) throw new MeetupError('MEETUP_NOT_FOUND', 'Meetup not found');
    return toMeetupDetail(current, actorId);
  }
}
