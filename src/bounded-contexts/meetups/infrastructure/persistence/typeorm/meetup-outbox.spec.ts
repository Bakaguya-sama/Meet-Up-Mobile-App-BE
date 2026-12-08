import {
  Meetup,
  type MeetupDetails,
} from '../../../domain/aggregates/meetup.aggregate';
import type { OutboxPort } from '../../../../../shared-kernel/application/outbox.port';
import { writeMeetupEvents } from './meetup-outbox';

const now = new Date('2030-01-01T10:00:00Z');
const details: MeetupDetails = {
  title: 'Coffee',
  description: null,
  scheduledAt: new Date('2030-01-01T12:00:00Z'),
  invitationDeadlineAt: new Date('2030-01-01T11:00:00Z'),
  searchRadiusM: 5000,
  placeType: 'cafe',
  recommendationMode: 'balanced',
};
const create = () =>
  Meetup.create(
    {
      ...details,
      id: 'meetup',
      organizerId: 'alice',
      organizerParticipantId: 'pa',
      invitees: [{ id: 'pb', userId: 'bob' }],
    },
    now,
  );

describe('Meetup notification outbox', () => {
  it('keeps cancellation push for a pending invitee and leaves the delayed reminder to the worker', async () => {
    const meetup = Meetup.reconstitute(create().snapshot());
    meetup.cancel('alice', now);
    const add = jest
      .fn<ReturnType<OutboxPort['add']>, Parameters<OutboxPort['add']>>()
      .mockResolvedValue(undefined);
    await writeMeetupEvents(meetup, { add });
    expect(
      add.mock.calls.map(([event, delivery]) => [event.eventName, delivery]),
    ).toEqual([
      [
        'MeetupCancelled.v1',
        { destination: 'realtime', recipientIds: ['alice', 'bob'] },
      ],
      ['MeetupCancelled.v1', { destination: 'push', recipientIds: ['bob'] }],
    ]);
  });

  it.each([-1, 0, 1])(
    'schedules the reminder only before the cutoff (delta %i ms)',
    async (delta) => {
      const meetup = Meetup.reconstitute(create().snapshot());
      const scheduledAt = details.scheduledAt!;
      const cutoff = new Date(scheduledAt.getTime() - 30 * 60_000);
      meetup.finalize(
        'alice',
        {
          runId: 'run',
          recommendationPlaceId: 'place',
          canonicalCandidateKey: 'key',
          scheduledAtSnapshot: scheduledAt,
        },
        [],
        new Date(cutoff.getTime() + delta),
      );
      const add = jest
        .fn<ReturnType<OutboxPort['add']>, Parameters<OutboxPort['add']>>()
        .mockResolvedValue(undefined);
      await writeMeetupEvents(meetup, { add });
      const pushes = add.mock.calls.filter(
        ([, delivery]) => delivery.destination === 'push',
      );
      expect(pushes.map(([event]) => event.eventName)).toEqual(
        delta < 0
          ? ['MeetupFinalized.v1', 'MeetupReminderDue.v1']
          : ['MeetupFinalized.v1'],
      );
      if (delta < 0) expect(pushes[1][1].deliverAfter).toEqual(cutoff);
    },
  );

  it('keeps a single dedicated push when schedule and generic update are both recorded', async () => {
    const meetup = Meetup.reconstitute(create().snapshot());
    const sameTime = new Date('2030-01-01T19:00:00+07:00');
    expect(meetup.changeSchedule('alice', 0, sameTime, {}, now)).toBe(false);
    const scheduledAt = new Date('2030-01-01T13:00:00Z');
    meetup.changeSchedule('alice', 0, scheduledAt, {}, now);
    const add = jest
      .fn<ReturnType<OutboxPort['add']>, Parameters<OutboxPort['add']>>()
      .mockResolvedValue(undefined);
    await writeMeetupEvents(meetup, { add });
    expect(
      add.mock.calls.map(([event, delivery]) => [
        event.eventName,
        delivery.destination,
      ]),
    ).toEqual([
      ['MeetupUpdated.v1', 'realtime'],
      ['MeetupScheduleChanged.v1', 'realtime'],
      ['MeetupScheduleChanged.v1', 'push'],
    ]);
  });
  it('distinguishes legacy schedule changes from a deadline-only edit', async () => {
    const meetup = Meetup.reconstitute(create().snapshot());
    meetup.update(
      'alice',
      { invitationDeadlineAt: new Date('2030-01-01T10:45:00Z') },
      now,
    );
    expect(meetup.pendingEvents().map(({ name }) => name)).toEqual([
      'MeetupUpdated',
    ]);
    const changed = Meetup.reconstitute(meetup.snapshot());
    changed.update(
      'alice',
      { scheduledAt: new Date('2030-01-01T13:00:00Z') },
      now,
    );
    const add = jest
      .fn<ReturnType<OutboxPort['add']>, Parameters<OutboxPort['add']>>()
      .mockResolvedValue(undefined);
    await writeMeetupEvents(changed, { add });
    expect(
      add.mock.calls
        .filter(([, delivery]) => delivery.destination === 'push')
        .map(([event]) => event.eventName),
    ).toEqual(['MeetupScheduleChanged.v1']);
  });
});
