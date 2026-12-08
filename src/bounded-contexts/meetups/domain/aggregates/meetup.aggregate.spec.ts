import type { MeetupErrorCode } from '../errors/meetup.error';
import {
  Meetup,
  timePollStatus,
  type MeetupDetails,
  type MeetupStatus,
} from './meetup.aggregate';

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
const create = (overrides: Partial<MeetupDetails> & { preferenceDeadlineAt?: Date } = {}) =>
  Meetup.create(
    {
      ...details,
      ...overrides,
      id: 'meetup',
      organizerId: 'alice',
      organizerParticipantId: 'pa',
      invitees: [{ id: 'pb', userId: 'bob' }],
    },
    now,
  );
const code = (value: MeetupErrorCode): Record<string, unknown> =>
  expect.objectContaining({ code: value }) as Record<string, unknown>;

describe('Meetup aggregate', () => {
  it('uses the exact poll deadline, rejects expired options and keeps a finalized decision', () => {
    const deadlineAt = new Date('2030-01-01T10:30:00Z');
    const scheduledAt = new Date('2030-01-01T12:00:00Z');
    const poll = { id: 'poll', deadlineAt, options: [
      { id: 'one', scheduledAt },
      { id: 'two', scheduledAt: new Date('2030-01-01T12:30:00Z') },
    ] };
    const meetup = Meetup.reconstitute({ ...create().snapshot(), scheduledAt: null, timePoll: poll });
    expect(() => meetup.replaceTimePollVotes('bob', ['one'], now)).toThrow(code('MEETUP_FORBIDDEN'));
    meetup.replaceTimePollVotes('alice', ['one', 'two'], new Date(deadlineAt.getTime() - 1));
    expect(meetup.pendingTimePollVoteReplacement()).toMatchObject({ optionIds: ['one', 'two'] });
    expect(() => meetup.replaceTimePollVotes('alice', [], deadlineAt)).toThrow(code('MEETUP_TIME_POLL_CLOSED'));
    expect(() => meetup.finalizeTimePoll('alice', { optionId: 'one', requestHash: 'same' }, now))
      .toThrow(code('MEETUP_TIME_POLL_OPEN'));
    expect(() => meetup.finalizeTimePoll('alice', { optionId: 'one', requestHash: 'same' }, scheduledAt))
      .toThrow(code('MEETUP_TIME_OPTION_EXPIRED'));
    expect(timePollStatus(poll, 'inviting', new Date('2030-01-01T12:30:00Z'))).toBe('EXPIRED');
    expect(() => meetup.finalizeTimePoll('alice', { optionId: 'two', requestHash: 'new' }, new Date('2030-01-01T12:30:00Z')))
      .toThrow(code('MEETUP_TIME_POLL_EXPIRED'));
    expect(meetup.finalizeTimePoll('alice', { optionId: 'one', requestHash: 'same' }, deadlineAt)).toBe(true);
    expect(meetup.finalizeTimePoll('alice', { optionId: 'one', requestHash: 'same' }, scheduledAt)).toBe(false);
    expect(() => meetup.finalizeTimePoll('alice', { optionId: 'two', requestHash: 'different' }, deadlineAt))
      .toThrow(code('MEETUP_TIME_POLL_FINALIZED'));
    expect(meetup.snapshot().scheduledAt?.getTime()).toBe(scheduledAt.getTime());
    expect(
      meetup
        .pendingEvents()
        .filter(({ name }) => name === 'MeetupTimeConfirmed'),
    ).toHaveLength(1);
  });

  it('closes both windows before the poll deadline and rejects an old round after reopen', () => {
    const deadlineAt = new Date('2030-01-01T10:30:00Z');
    const scheduledAt = new Date('2030-01-01T12:00:00Z');
    const meetup = Meetup.reconstitute({
      ...create({ preferenceDeadlineAt: deadlineAt }).snapshot(),
      scheduledAt: null,
      timePoll: { id: 'poll', deadlineAt, options: [{ id: 'one', scheduledAt }] },
    });
    const early = { optionId: 'one', requestHash: 'early-round-one' };
    expect(() => meetup.closePreferenceCollectionEarly('alice', 1, deadlineAt, early))
      .toThrow(code('MEETUP_TIME_POLL_DEADLINE_PASSED'));
    expect(meetup.closePreferenceCollectionEarly('alice', 1, now, early)).toBe(true);
    expect(meetup.closePreferenceCollectionEarly('alice', 1, deadlineAt, early)).toBe(false);
    expect(() => meetup.closePreferenceCollectionEarly('alice', 1, now, { ...early, requestHash: 'different' }))
      .toThrow(code('MEETUP_TIME_POLL_FINALIZED'));
    expect(() => meetup.finalizeTimePoll('alice', { ...early, requestHash: 'regular' }, deadlineAt))
      .toThrow(code('MEETUP_TIME_POLL_FINALIZED'));
    expect(
      meetup
        .pendingEvents()
        .filter(({ name }) => name === 'MeetupTimeConfirmed'),
    ).toHaveLength(1);
    expect(meetup.snapshot()).toMatchObject({
      scheduledAt, preferenceDeadlineAt: deadlineAt, preferenceClosedAt: now,
      timePoll: { chosenOptionId: 'one', closedAt: now, deadlineAt },
    });
    expect(() => meetup.replaceTimePollVotes('alice', [], now)).toThrow(code('MEETUP_TIME_POLL_CLOSED'));
    expect(meetup.reopenPreferenceCollection('alice', 1, now, deadlineAt)).toBe(true);
    expect(() => meetup.closePreferenceCollectionEarly('alice', 1, deadlineAt, early))
      .toThrow(code('PREFERENCE_ROUND_MISMATCH'));
    expect(meetup.snapshot()).toMatchObject({
      preferenceRound: 2, preferenceClosedAt: null,
      scheduledAt, timePoll: { chosenOptionId: 'one', closedAt: now, deadlineAt },
    });
  });

  it('keeps an early closure after a failed run, and clears it only for a new round', () => {
    const deadlineAt = new Date('2030-01-01T10:30:00Z');
    const meetup = create({ preferenceDeadlineAt: deadlineAt });
    expect(() => meetup.closePreferenceCollectionEarly('bob', 1, now)).toThrow(code('MEETUP_FORBIDDEN'));
    meetup.setParticipantPreferences('alice', [], 250, now);
    expect(meetup.closePreferenceCollectionEarly('alice', 1, now)).toBe(true);
    expect(meetup.closePreferenceCollectionEarly('alice', 1, now)).toBe(false);
    expect(() => meetup.setParticipantPreferences('alice', [], 300, now)).toThrow(code('PREFERENCE_COLLECTION_CLOSED_EARLY'));
    expect(meetup.startPreferenceRun('alice', 'run', now)).toBe(1);
    meetup.releaseFailedPreferenceRun('run', 1, now);
    expect(meetup.snapshot().preferenceCollectionStatus).toBe('COLLECTING');
    expect(() => meetup.setParticipantPreferences('alice', [], 300, now)).toThrow(code('PREFERENCE_COLLECTION_CLOSED_EARLY'));
    expect(meetup.reopenPreferenceCollection('alice', 1, now, deadlineAt)).toBe(true);
    expect(meetup.snapshot()).toMatchObject({ preferenceRound: 2, preferenceClosedAt: null });
    expect(meetup.snapshot().participants[0].budgetVnd).toBe(250);
    expect(() => meetup.closePreferenceCollectionEarly('alice', 1, now)).toThrow(code('PREFERENCE_ROUND_MISMATCH'));
  });
  it('closes timed writes at the exact boundary and only reopens with a new deadline', () => {
    const deadline = new Date('2030-01-01T10:30:00Z');
    const nextDeadline = new Date('2030-01-01T11:00:00Z');
    const meetup = create({ preferenceDeadlineAt: deadline });
    expect(() => meetup.startPreferenceRun('alice', 'run-1', now))
      .toThrow(code('PREFERENCE_COLLECTION_OPEN'));
    meetup.setParticipantPreferences('bob', [], 100, new Date(deadline.getTime() - 1));
    expect(() => meetup.setParticipantPreferences('bob', [], 200, deadline))
      .toThrow(code('PREFERENCE_DEADLINE_PASSED'));
    expect(meetup.startPreferenceRun('alice', 'run-1', deadline)).toBe(1);
    expect(() => meetup.reopenPreferenceCollection('alice', 1, deadline))
      .toThrow(code('INVALID_INPUT'));
    expect(meetup.reopenPreferenceCollection('alice', 1, deadline, nextDeadline)).toBe(true);
    expect(meetup.reopenPreferenceCollection('alice', 1, deadline, nextDeadline)).toBe(false);
    expect(meetup.snapshot().participants[1].budgetVnd).toBe(100);
    meetup.setParticipantPreferences('bob', [], 200, deadline);
    expect(meetup.snapshot().preferenceRound).toBe(2);
  });
  it('creates inviting with an accepted organizer and no member cap (BR-19)', () => {
    const meetup = Meetup.create(
      {
        ...details,
        id: 'large',
        organizerId: 'alice',
        organizerParticipantId: 'pa',
        invitees: Array.from({ length: 501 }, (_, n) => ({
          id: `p${n}`,
          userId: `u${n}`,
        })),
      },
      now,
    );
    expect(meetup.snapshot().status).toBe('inviting');
    expect(meetup.snapshot().participants).toHaveLength(502);
    expect(meetup.snapshot().participants[0]).toMatchObject({
      userId: 'alice',
      status: 'accepted',
    });
    expect(meetup.pendingEvents()[0].name).toBe('MeetupCreated');
  });

  it.each([
    { title: '  ' },
    { searchRadiusM: 99 },
    { searchRadiusM: 50001 },
    { searchRadiusM: 100.5 },
    { scheduledAt: now },
    { invitationDeadlineAt: now },
    { invitationDeadlineAt: new Date('2030-01-01T13:00:00Z') },
    { scheduledAt: new Date('invalid') },
    { placeType: 'invalid type' },
  ])('rejects invalid details %j', (patch) => {
    expect(() => create(patch)).toThrow(code('INVALID_INPUT'));
  });

  it('keeps recommendationMode organizer-only and rejects unknown modes', () => {
    const meetup = create();
    expect(() =>
      meetup.update('bob', { recommendationMode: 'balanced' }, now),
    ).toThrow(code('MEETUP_FORBIDDEN'));
    expect(() =>
      meetup.update(
        'alice',
        { recommendationMode: 'unknown' as 'balanced' },
        now,
      ),
    ).toThrow(code('INVALID_INPUT'));
    meetup.update(
      'alice',
      { recommendationMode: 'balanced', title: 'Tea' },
      now,
    );
    expect(meetup.snapshot()).toMatchObject({
      title: 'Tea',
      recommendationMode: 'balanced',
    });
  });

  it.each(['selected', 'cancelled', 'finished'] as MeetupStatus[])(
    'freezes details and participants in %s',
    (status) => {
      const meetup = Meetup.reconstitute({ ...create().snapshot(), status });
      for (const change of [
        () => meetup.update('alice', { title: 'Changed' }, now),
        () => meetup.invite('alice', [{ id: 'pc', userId: 'carol' }], now),
        () => meetup.respond('bob', 'accepted', now),
        () => meetup.remove('alice', 'bob', now),
      ]) {
        expect(change).toThrow(code('MEETUP_NOT_EDITABLE'));
      }
    },
  );

  it('rejects a response exactly at the invitation deadline', () => {
    const meetup = create();
    expect(() =>
      meetup.respond('bob', 'accepted', details.invitationDeadlineAt),
    ).toThrow(code('MEETUP_INVITATION_EXPIRED'));
    expect(meetup.snapshot().participants[1].status).toBe('invited');
  });

  it('locks organizer changes after the deadline but permits member preferences and leaving before finalization', () => {
    const meetup = create();
    meetup.respond('bob', 'accepted', now);
    const deadline = details.invitationDeadlineAt;
    expect(() =>
      meetup.update('alice', { title: 'Changed' }, deadline),
    ).toThrow(code('MEETUP_INVITATION_EXPIRED'));
    expect(() => meetup.remove('alice', 'bob', deadline)).toThrow(
      code('MEETUP_INVITATION_EXPIRED'),
    );
    meetup.setParticipantPreferences(
      'bob',
      [{ activityTagId: 1, level: 'high' }],
      undefined,
      deadline,
    );
    meetup.leave('bob', deadline);
    expect(meetup.snapshot().participants[1].status).toBe('left');
  });

  it('accepts only once and protects the organizer from leaving/removal', () => {
    const meetup = create();
    meetup.respond('bob', 'accepted', now);
    expect(() => meetup.respond('bob', 'declined', now)).toThrow(
      code('MEETUP_MEMBER_CONFLICT'),
    );
    expect(() => meetup.leave('alice', now)).toThrow(code('MEETUP_FORBIDDEN'));
    expect(() => meetup.remove('alice', 'alice', now)).toThrow(
      code('MEETUP_FORBIDDEN'),
    );
    meetup.leave('bob', now);
    expect(meetup.snapshot().participants[1]).toMatchObject({
      status: 'left',
      leftAt: now,
    });
    expect(() => meetup.assertVisible('bob')).toThrow(code('MEETUP_NOT_FOUND'));
  });

  it('removes pending or accepted members and reinvites using the existing participant identity', () => {
    const meetup = create();
    meetup.remove('alice', 'bob', now);
    meetup.invite('alice', [{ id: 'replacement-id', userId: 'bob' }], now);
    expect(meetup.snapshot().participants[1]).toMatchObject({
      id: 'pb',
      status: 'invited',
      respondedAt: null,
      joinedAt: null,
      leftAt: null,
    });
    meetup.respond('bob', 'declined', now);
    meetup.invite('alice', [{ id: 'another-id', userId: 'bob' }], now);
    expect(meetup.snapshot().participants).toHaveLength(2);
  });

  it('preserves meetup preferences on reinvitation', () => {
    const meetup = create();
    meetup.respond('bob', 'accepted', now);
    meetup.setParticipantPreferences(
      'bob',
      [{ activityTagId: 1, level: 'avoid' }],
      undefined,
      now,
    );
    meetup.leave('bob', now);
    meetup.invite('alice', [{ id: 'new-id', userId: 'bob' }], now);
    expect(meetup.snapshot().participants[1]).toMatchObject({
      id: 'pb',
      status: 'invited',
      preferences: [{ activityTagId: 1, level: 'avoid' }],
    });
  });

  it('rejects mixed duplicate invitations without partially changing the aggregate', () => {
    const meetup = create();
    expect(() =>
      meetup.invite(
        'alice',
        [
          { id: 'pc', userId: 'carol' },
          { id: 'pb2', userId: 'bob' },
        ],
        now,
      ),
    ).toThrow(code('MEETUP_MEMBER_CONFLICT'));
    expect(meetup.snapshot().participants).toHaveLength(2);
  });

  it('hides unrelated meetups and requires the organizer to cancel', () => {
    const meetup = create();
    expect(() => meetup.cancel('carol', now)).toThrow(code('MEETUP_NOT_FOUND'));
    expect(() => meetup.cancel('bob', now)).toThrow(code('MEETUP_FORBIDDEN'));
    meetup.cancel('alice', now);
    expect(meetup.snapshot()).toMatchObject({
      status: 'cancelled',
      cancelledAt: now,
    });
    expect(() => meetup.cancel('alice', now)).toThrow(
      code('MEETUP_INVALID_TRANSITION'),
    );
  });

  it('finishes only a selected meetup that has started', () => {
    expect(() => create().finish('alice', details.scheduledAt)).toThrow(
      code('MEETUP_INVALID_TRANSITION'),
    );
    const meetup = Meetup.reconstitute({
      ...create().snapshot(),
      status: 'selected',
    });
    expect(() => meetup.finish('alice', now)).toThrow(
      code('MEETUP_INVALID_TRANSITION'),
    );
    meetup.finish('alice', details.scheduledAt);
    expect(meetup.snapshot()).toMatchObject({
      status: 'finished',
      finishedAt: details.scheduledAt,
    });
    expect(() => meetup.cancel('alice', details.scheduledAt)).toThrow(
      code('MEETUP_INVALID_TRANSITION'),
    );
  });

  it('does not expose mutable state or events', () => {
    const meetup = create();
    meetup.snapshot().participants[0].status = 'removed';
    meetup.snapshot().scheduledAt.setFullYear(2000);
    meetup.pendingEvents()[0].recipientIds.length = 0;
    expect(meetup.snapshot().participants[0].status).toBe('accepted');
    expect(meetup.snapshot().scheduledAt.getUTCFullYear()).toBe(2030);
    expect(meetup.pendingEvents()[0].recipientIds).toEqual(['bob']);
  });

  describe('participant preferences (UC-09, BR-21)', () => {
    it('sets temporary preferences for accepted participant and emits PreferenceUpdated', () => {
      const meetup = create();
      meetup.setParticipantPreferences(
        'alice',
        [
          { activityTagId: 1, level: 'high' },
          { activityTagId: 2, level: 'avoid' },
        ],
        undefined,
        now,
      );

      const snapshot = meetup.snapshot();
      const alice = snapshot.participants.find((p) => p.userId === 'alice')!;
      expect(alice.preferences).toEqual([
        {
          activityTagId: 1,
          level: 'high',
          source: 'meetup_input',
          updatedAt: now,
        },
        {
          activityTagId: 2,
          level: 'avoid',
          source: 'meetup_input',
          updatedAt: now,
        },
      ]);

      const prefEvents = meetup
        .pendingEvents()
        .filter((e) => e.name === 'PreferenceUpdated');
      expect(prefEvents).toHaveLength(1);
      expect(prefEvents[0]).toMatchObject({
        name: 'PreferenceUpdated',
        meetupId: 'meetup',
        participantId: 'pa',
        userId: 'alice',
        occurredAt: now,
        recipientIds: ['alice'],
      });
    });

    it('allows invited participant to set temporary preferences before finalization', () => {
      const meetup = create();
      meetup.setParticipantPreferences(
        'bob',
        [{ activityTagId: 3, level: 'normal' }],
        undefined,
        now,
      );

      const bob = meetup
        .snapshot()
        .participants.find((p) => p.userId === 'bob')!;
      expect(bob.preferences).toHaveLength(1);
      expect(bob.preferences![0]).toMatchObject({
        activityTagId: 3,
        level: 'normal',
        source: 'meetup_input',
      });
    });

    it('rejects duplicate activity tag IDs or invalid levels', () => {
      const meetup = create();
      expect(() =>
        meetup.setParticipantPreferences(
          'alice',
          [
            { activityTagId: 1, level: 'high' },
            { activityTagId: 1, level: 'avoid' },
          ],
          undefined,
          now,
        ),
      ).toThrow(code('INVALID_INPUT'));

      expect(() =>
        meetup.setParticipantPreferences(
          'alice',
          [
            {
              activityTagId: 1,
              level: 'invalid' as 'high',
            },
          ],
          undefined,
          now,
        ),
      ).toThrow(code('INVALID_INPUT'));
    });

    it('clears preferences so profile fallback can be used', () => {
      const meetup = create();
      meetup.setParticipantPreferences(
        'alice',
        [{ activityTagId: 1, level: 'high' }],
        undefined,
        now,
      );
      meetup.setParticipantPreferences('alice', [], undefined, now);
      expect(meetup.snapshot().participants[0].preferences).toEqual([]);
      expect(
        meetup.pendingEvents().filter((e) => e.name === 'PreferenceUpdated'),
      ).toHaveLength(2);
    });

    it('rejects setting preferences when participant is not in meetup', () => {
      const meetup = create();
      expect(() =>
        meetup.setParticipantPreferences(
          'stranger',
          [{ activityTagId: 1, level: 'high' }],
          undefined,
          now,
        ),
      ).toThrow(code('MEETUP_NOT_FOUND'));
    });

    it('rejects setting preferences when participant has left or was removed', () => {
      const meetup = create();
      meetup.respond('bob', 'accepted', now);
      meetup.leave('bob', now);

      expect(() =>
        meetup.setParticipantPreferences(
          'bob',
          [{ activityTagId: 1, level: 'high' }],
          undefined,
          now,
        ),
      ).toThrow(code('MEETUP_NOT_FOUND'));
    });

    it('rejects setting preferences when meetup is cancelled or finished', () => {
      const meetup = create();
      meetup.cancel('alice', now);

      expect(() =>
        meetup.setParticipantPreferences(
          'alice',
          [{ activityTagId: 1, level: 'high' }],
          undefined,
          now,
        ),
      ).toThrow(code('MEETUP_NOT_EDITABLE'));
    });
  });
});
