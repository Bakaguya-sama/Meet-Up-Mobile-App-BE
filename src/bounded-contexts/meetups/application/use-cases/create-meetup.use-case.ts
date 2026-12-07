import { randomUUID } from 'node:crypto';
import { Meetup } from '../../domain/aggregates/meetup.aggregate';
import { MeetupError } from '../../domain/errors/meetup.error';
import type { CreateMeetupRequest } from '../dto/meetup-request.dto';
import { toMeetupDetail } from '../dto/meetup-response.dto';
import type { InviteeEligibilityPort } from '../ports/invitee-eligibility.port';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';

export class CreateMeetupUseCase {
  constructor(
    private readonly store: MeetupStorePort,
    private readonly eligibility: InviteeEligibilityPort,
    private readonly timePollCreationEnabled = false,
  ) {}

  async execute(actorId: string, input: CreateMeetupRequest) {
    actorId = actorId.toLowerCase();
    const inviteeIds = input.inviteeIds.map((id) => id.toLowerCase());
    const preferenceDeadlineAt = input.preferenceDeadlineAt
      ? new Date(input.preferenceDeadlineAt)
      : undefined;
    if (
      input.timePoll &&
      (!preferenceDeadlineAt || input.scheduledAt !== undefined)
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Supply a response deadline and omit the fixed time for a time poll',
      );
    }
    if (input.timePoll && !this.timePollCreationEnabled) {
      throw new MeetupError(
        'MEETUP_TIME_POLL_UNAVAILABLE',
        'Time poll creation is unavailable',
      );
    }
    const meetup = Meetup.create(
      {
        ...input,
        description: input.description ?? null,
        // Legacy persistence default only; this is not part of the BE-08 API.
        recommendationMode: 'balanced',
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
        preferenceDeadlineAt,
        timePoll:
          input.timePoll && preferenceDeadlineAt
            ? {
                id: randomUUID(),
                deadlineAt: preferenceDeadlineAt,
                options: input.timePoll.options.map((time) => ({
                  id: randomUUID(),
                  scheduledAt: new Date(time),
                })),
              }
            : undefined,
        invitationDeadlineAt: new Date(input.invitationDeadlineAt),
        voteDeadlineAt: input.voteDeadlineAt
          ? new Date(input.voteDeadlineAt)
          : null,
        id: randomUUID(),
        organizerId: actorId,
        organizerParticipantId: randomUUID(),
        invitees: inviteeIds.map((userId) => ({ id: randomUUID(), userId })),
      },
      new Date(),
    );
    const eligible = new Set(
      await this.eligibility.eligibleIds(actorId, inviteeIds),
    );
    if (inviteeIds.some((id) => !eligible.has(id)))
      throw new MeetupError(
        'MEETUP_INVITEE_UNAVAILABLE',
        'Invitees must be active accepted friends',
      );
    await this.store.insert(meetup);
    return toMeetupDetail(meetup.snapshot(), actorId);
  }
}
