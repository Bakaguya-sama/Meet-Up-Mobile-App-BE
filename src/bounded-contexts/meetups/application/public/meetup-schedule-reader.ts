import { MeetupError } from '../../domain/errors/meetup.error';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';

/** Public temporal contract; no meetup aggregate or persistence model escapes. */
export class MeetupScheduleReader {
  constructor(private readonly store: MeetupStorePort) {}

  async reminderRecipients(
    input: { meetupId: string; scheduleRevision: number; scheduledAt: string },
    now: Date,
  ): Promise<{ recipients: string[]; reason?: string }> {
    const meetup = await this.store.findById(input.meetupId);
    if (
      !meetup ||
      meetup.status !== 'selected' ||
      !(meetup.chosenRecommendationPlaceId || meetup.directPlace)
    ) {
      return { recipients: [], reason: 'REMINDER_MEETUP_NOT_SELECTED' };
    }
    if (
      (meetup.scheduleRevision ?? 0) !== input.scheduleRevision ||
      !meetup.scheduledAt ||
      meetup.scheduledAt.getTime() !== Date.parse(input.scheduledAt)
    ) {
      return { recipients: [], reason: 'REMINDER_STALE_SCHEDULE' };
    }
    if (meetup.scheduledAt <= now)
      return { recipients: [], reason: 'REMINDER_TIME_PASSED' };
    const recipients = meetup.participants
      .filter((member) => member.status === 'accepted')
      .map((member) => member.userId);
    return recipients.length
      ? { recipients }
      : { recipients, reason: 'REMINDER_NO_ACCEPTED_RECIPIENTS' };
  }

  async getScheduledAt(meetupId: string): Promise<Date | null> {
    const meetup = await this.store.findById(meetupId.toLowerCase());
    if (!meetup) {
      throw new MeetupError('MEETUP_NOT_FOUND', 'Meetup not found');
    }
    return meetup.scheduledAt && new Date(meetup.scheduledAt);
  }
}
