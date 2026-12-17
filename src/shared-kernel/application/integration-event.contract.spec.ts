import {
  EVENT_ERROR_CODES,
  isIntegrationEvent,
} from './integration-event.contract';

const eventId = 'a6d1f34d-09e9-49b5-bf30-3cb989dbd95c';

describe('integration event contract', () => {
  it('accepts a versioned event with an idempotency key', () => {
    expect(
      isIntegrationEvent({
        eventId,
        eventName: 'MeetupMemberChanged.v1',
        occurredAt: '2026-10-12T00:00:00.000Z',
        meetupId: '3cac3fec-7fb1-4ef4-8a4e-77f0177e510d',
        userId: '483379b5-6fbf-46b2-bab9-d67fbe1c5cbf',
        membershipStatus: 'accepted',
      }),
    ).toBe(true);
  });

  it('rejects unversioned events and sensitive location data', () => {
    expect(
      isIntegrationEvent({
        eventId,
        eventName: 'LocationUpdated',
        occurredAt: '2026-10-12T00:00:00.000Z',
        ownerId: '483379b5-6fbf-46b2-bab9-d67fbe1c5cbf',
        location: { visibility: 'approximate' },
      }),
    ).toBe(false);
    expect(
      isIntegrationEvent({
        eventId,
        eventName: 'LocationUpdated.v1',
        occurredAt: '2026-10-12T00:00:00.000Z',
        ownerId: '483379b5-6fbf-46b2-bab9-d67fbe1c5cbf',
        location: {
          visibility: 'exact',
          latitude: 10.7626,
          deviceToken: 'must-not-leak',
        },
      }),
    ).toBe(false);
  });

  it('publishes the agreed error-code vocabulary', () => {
    expect(EVENT_ERROR_CODES.EVENT_ALREADY_PROCESSED).toBe(
      'EVENT_ALREADY_PROCESSED',
    );
  });

  it('accepts a versioned direct-chat delivery event', () => {
    expect(
      isIntegrationEvent({
        eventId,
        eventName: 'DirectChatMessageCreated.v1',
        occurredAt: '2026-10-12T00:00:00.000Z',
        conversationId: '3cac3fec-7fb1-4ef4-8a4e-77f0177e510d',
        messageId: '483379b5-6fbf-46b2-bab9-d67fbe1c5cbf',
        senderUserId: '483379b5-6fbf-46b2-bab9-d67fbe1c5cbf',
        recipientUserId: 'a6d1f34d-09e9-49b5-bf30-3cb989dbd95c',
      }),
    ).toBe(true);
  });

  it('accepts privacy-safe moment comment and reply notification events', () => {
    expect(
      isIntegrationEvent({
        eventId,
        eventName: 'MomentCommentCreated.v1',
        occurredAt: '2026-12-17T00:00:00.000Z',
        postId: '3cac3fec-7fb1-4ef4-8a4e-77f0177e510d',
        commentId: '483379b5-6fbf-46b2-bab9-d67fbe1c5cbf',
        authorUserId: 'a6d1f34d-09e9-49b5-bf30-3cb989dbd95c',
        recipientUserId: 'd54a1f2c-5cc3-4aed-b4d9-69374b05a88b',
        parentCommentId: 'e028c77f-4a8c-4aa9-87e2-85f7428a8de6',
      }),
    ).toBe(true);
    expect(
      isIntegrationEvent({
        eventId,
        eventName: 'MomentCommentCreated.v1',
        occurredAt: '2026-12-17T00:00:00.000Z',
        postId: '3cac3fec-7fb1-4ef4-8a4e-77f0177e510d',
        commentId: '483379b5-6fbf-46b2-bab9-d67fbe1c5cbf',
        authorUserId: 'a6d1f34d-09e9-49b5-bf30-3cb989dbd95c',
        recipientUserId: 'd54a1f2c-5cc3-4aed-b4d9-69374b05a88b',
        content: 'comment text is not allowed in durable events',
      }),
    ).toBe(false);
  });

  it('rejects signed attachment URLs in durable chat events', () => {
    expect(
      isIntegrationEvent({
        eventId,
        eventName: 'DirectChatMessageCreated.v1',
        occurredAt: '2026-10-12T00:00:00.000Z',
        conversationId: '3cac3fec-7fb1-4ef4-8a4e-77f0177e510d',
        messageId: '483379b5-6fbf-46b2-bab9-d67fbe1c5cbf',
        senderUserId: '483379b5-6fbf-46b2-bab9-d67fbe1c5cbf',
        recipientUserId: 'a6d1f34d-09e9-49b5-bf30-3cb989dbd95c',
        textContent: 'must be fetched over authorized HTTP',
        downloadUrl: 'https://storage.example/signed',
      }),
    ).toBe(false);
  });
});
