import { randomUUID } from 'node:crypto';
import type { IntegrationEvent } from '../../../../../shared-kernel/application/integration-event.contract';
import type { OutboxPort } from '../../../../../shared-kernel/application/outbox.port';
import type { Meetup } from '../../../domain/aggregates/meetup.aggregate';

export async function writeMeetupEvents(
  meetup: Meetup,
  outbox: OutboxPort,
): Promise<void> {
  const state = meetup.snapshot();
  const events = meetup.pendingEvents();
  const scheduleChanged = events.some(
    (event) => event.name === 'MeetupScheduleChanged',
  );
  for (const event of events) {
    const metadata = {
      eventId: randomUUID(),
      meetupId: event.meetupId,
      occurredAt: event.occurredAt.toISOString(),
    };
    let integration: IntegrationEvent;
    switch (event.name) {
      case 'MeetupTimeConfirmed':
      case 'MeetupScheduleChanged': {
        if (!state.scheduledAt)
          throw new Error('Schedule notification requires an official time');
        integration = {
          ...metadata,
          eventName: `${event.name}.v1`,
          scheduledAt: state.scheduledAt.toISOString(),
          scheduleRevision: state.scheduleRevision ?? 0,
        };
        break;
      }
      case 'MeetupCreated':
        integration = {
          ...metadata,
          eventName: 'MeetupCreated.v1',
          organizerId: state.organizerId,
          inviteeIds: event.recipientIds,
        };
        break;
      case 'MeetupMemberChanged':
        integration = {
          ...metadata,
          eventName: 'MeetupMemberChanged.v1',
          userId: event.userId!,
          membershipStatus: event.membershipStatus!,
        };
        break;
      case 'PreferenceUpdated':
        integration = {
          ...metadata,
          eventName: 'PreferenceUpdated.v1',
          participantId: event.participantId!,
        };
        break;
      case 'MeetupFinalized':
        if (!state.scheduledAt)
          throw new Error('Finalized meetup requires a scheduled time');
        if (state.directPlace) {
          integration = {
            ...metadata,
            eventName: 'MeetupFinalized.v2',
            placeSelectionMode: 'DIRECT',
            provider: state.directPlace.provider,
            providerPlaceId: state.directPlace.placeId,
            scheduledAt: state.scheduledAt.toISOString(),
          };
          break;
        }
        integration = {
          ...metadata,
          eventName: 'MeetupFinalized.v1',
          runId: event.runId!,
          placeId: event.placeId!,
          canonicalCandidateKey: event.canonicalCandidateKey!,
          scheduledAt: state.scheduledAt.toISOString(),
        };
        break;
      default:
        integration = { ...metadata, eventName: `${event.name}.v1` };
    }
    await outbox.add(integration, {
      destination: 'realtime',
      recipientIds: event.recipientIds,
    });
    if (
      event.name === 'MeetupCreated' ||
      (event.name === 'MeetupUpdated' && !scheduleChanged) ||
      event.name === 'MeetupTimeConfirmed' ||
      event.name === 'MeetupScheduleChanged' ||
      event.name === 'MeetupCancelled' ||
      event.name === 'MeetupFinalized' ||
      (event.name === 'MeetupMemberChanged' &&
        event.membershipStatus === 'invited')
    ) {
      // Outbox uses eventId as its row PK, so each destination has its own delivery ID.
      await outbox.add(
        { ...integration, eventId: randomUUID() },
        {
          destination: 'push',
          recipientIds:
            event.name === 'MeetupMemberChanged'
              ? [event.userId!]
              : event.recipientIds.filter((id) => id !== state.organizerId),
        },
      );
    }
    if (
      integration.eventName === 'MeetupFinalized.v1' ||
      integration.eventName === 'MeetupFinalized.v2'
    ) {
      const deliverAfter = new Date(
        Date.parse(integration.scheduledAt) - 30 * 60_000,
      );
      if (event.occurredAt < deliverAfter) {
        await outbox.add(
          {
            ...metadata,
            eventId: randomUUID(),
            eventName: 'MeetupReminderDue.v1',
            scheduledAt: integration.scheduledAt,
            scheduleRevision: state.scheduleRevision ?? 0,
          },
          { destination: 'push', deliverAfter },
        );
      }
    }
  }
}
