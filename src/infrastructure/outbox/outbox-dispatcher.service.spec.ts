import { MeetupMembershipReader } from '../../bounded-contexts/meetups/application/public/meetup-membership-reader';
import { ChatNotificationReader } from '../../bounded-contexts/chat/application/public/chat-notification-reader';
import type { MeetupScheduleReader } from '../../bounded-contexts/meetups/application/public/meetup-schedule-reader';
import { OutboxDispatcher } from './outbox-dispatcher.service';

describe('OutboxDispatcher chat push', () => {
  it('keeps the Socket sender and checks current meetup membership before push', async () => {
    const realtime = { publish: jest.fn() };
    const push = { send: jest.fn() };
    const active = jest
      .fn()
      .mockResolvedValue(['sender', 'accepted', 'joinedAfterMessage']);
    const memberships = {
      listActiveChatRecipientIds: active,
    } as unknown as MeetupMembershipReader;
    const dispatcher = new OutboxDispatcher(
      realtime,
      push,
      undefined,
      memberships,
    );
    const event = {
      eventName: 'MeetupChatMessageCreated.v1' as const,
      eventId: 'event',
      occurredAt: '2030-01-01T00:00:00Z',
      meetupId: 'meetup',
      conversationId: 'conversation',
      messageId: 'message',
      senderUserId: 'sender',
    };
    await dispatcher.dispatch(event, 'realtime', [
      'sender',
      'accepted',
      'removed',
    ]);
    expect(realtime.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        room: 'user:sender',
        eventName: 'meetup:chat-message',
      }),
    );
    await dispatcher.dispatch(event, 'push', ['sender', 'accepted', 'removed']);
    expect(push.send).toHaveBeenCalledTimes(1);
    expect(push.send).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: 'accepted',
        title: 'New meetup message',
        body: 'Open the chat to read the message.',
        data: {
          type: 'chat.meetup_message',
          meetupId: 'meetup',
          conversationId: 'conversation',
          messageId: 'message',
          notificationId: 'event',
        },
      }),
    );
  });

  it('routes direct push by peer and suppresses delayed delivery after permission loss', async () => {
    const push = { send: jest.fn() };
    const allowed = jest
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const chats = {
      canNotifyDirect: allowed,
    } as unknown as ChatNotificationReader;
    const dispatcher = new OutboxDispatcher(
      { publish: jest.fn() },
      push,
      undefined,
      undefined,
      chats,
    );
    const event = {
      eventName: 'DirectChatMessageCreated.v1' as const,
      eventId: 'event',
      occurredAt: '2030-01-01T00:00:00Z',
      conversationId: 'conversation',
      messageId: 'message',
      senderUserId: 'sender',
      recipientUserId: 'recipient',
    };
    await dispatcher.dispatch(event, 'push', ['recipient']);
    expect(push.send).not.toHaveBeenCalled();
    await dispatcher.dispatch(event, 'push', ['recipient', 'sender', 'other']);
    expect(push.send).toHaveBeenCalledTimes(1);
    expect(push.send).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: 'recipient',
        title: 'New message',
        body: 'Open the chat to read the message.',
        data: {
          type: 'chat.direct_message',
          peerId: 'sender',
          conversationId: 'conversation',
          messageId: 'message',
          notificationId: 'event',
        },
      }),
    );
  });
});

describe('OutboxDispatcher meetup finalized push', () => {
  it('keeps the recommendation place ID and opens DIRECT by meetup ID alone', async () => {
    const push = { send: jest.fn() };
    const dispatcher = new OutboxDispatcher({ publish: jest.fn() }, push);
    const common = {
      eventId: 'event',
      occurredAt: '2030-01-01T00:00:00Z',
      meetupId: 'meetup',
      scheduledAt: '2030-01-01T12:00:00Z',
    };
    await dispatcher.dispatch(
      {
        ...common,
        eventName: 'MeetupFinalized.v1',
        runId: 'run',
        placeId: 'recommendation-place',
        canonicalCandidateKey: 'candidate',
      },
      'push',
      ['recipient'],
    );
    await dispatcher.dispatch(
      {
        ...common,
        eventName: 'MeetupFinalized.v2',
        placeSelectionMode: 'DIRECT',
        provider: 'GOOGLE_PLACES',
        providerPlaceId: 'provider-place',
      },
      'push',
      ['recipient'],
    );
    expect(
      push.send.mock.calls.map(([notification]) => notification.data),
    ).toEqual([
      {
        type: 'meetup.finalized',
        meetupId: 'meetup',
        placeId: 'recommendation-place',
      },
      { type: 'meetup.finalized', meetupId: 'meetup' },
    ]);
  });
});

describe('OutboxDispatcher schedule push', () => {
  it.each([
    [
      'MeetupTimeConfirmed.v1',
      'meetup.time_confirmed',
      'Meetup time confirmed',
      'Open the meetup to see the confirmed time.',
    ],
    [
      'MeetupScheduleChanged.v1',
      'meetup.schedule_changed',
      'Meetup time changed',
      'Open the meetup to see the new time.',
    ],
    [
      'MeetupReminderDue.v1',
      'meetup.reminder',
      'Your meetup is coming up',
      'Open the meetup to see the time and location.',
    ],
  ] as const)(
    'sends English copy for %s while preserving routing data',
    async (eventName, type, title, body) => {
      const push = { send: jest.fn() };
      const schedules = {
        reminderRecipients: jest
          .fn()
          .mockResolvedValue({ recipients: ['member'] }),
      } as unknown as MeetupScheduleReader;
      const dispatcher = new OutboxDispatcher(
        { publish: jest.fn() },
        push,
        schedules,
      );

      await dispatcher.dispatch(
        {
          eventName,
          eventId: 'event',
          meetupId: 'meetup',
          scheduleRevision: 1,
          occurredAt: '2030-01-01T00:00:00Z',
          scheduledAt: '2030-01-01T01:00:00Z',
        },
        'push',
        ['member'],
      );

      expect(push.send).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientId: 'member',
          title,
          body,
          data: { type, meetupId: 'meetup', notificationId: 'event' },
        }),
      );
    },
  );
});

describe('OutboxDispatcher nearby notification', () => {
  it('fans out only the privacy-safe deep-link payload at the push boundary', async () => {
    const realtime = { publish: jest.fn() };
    const push = { send: jest.fn().mockResolvedValue(undefined) };
    const dispatcher = new OutboxDispatcher(realtime, push);
    await dispatcher.dispatch(
      {
        eventId: '11111111-1111-4111-8111-111111111111',
        eventName: 'NearbyFriendDetected.v1',
        occurredAt: '2026-11-15T00:00:00.000Z',
        friendId: '22222222-2222-4222-8222-222222222222',
      },
      'push',
      ['33333333-3333-4333-8333-333333333333'],
    );
    expect(push.send).toHaveBeenCalledWith({
      recipientId: '33333333-3333-4333-8333-333333333333',
      eventId: '11111111-1111-4111-8111-111111111111',
      title: 'Friend nearby',
      body: 'A friend is nearby. You can create a new meetup.',
      data: {
        type: 'nearby.friend',
        friendId: '22222222-2222-4222-8222-222222222222',
      },
    });
    expect(realtime.publish).not.toHaveBeenCalled();
    expect(JSON.stringify(push.send.mock.calls)).not.toMatch(
      /latitude|longitude|distance|address|token/i,
    );
  });
});

describe('OutboxDispatcher moment comment notifications', () => {
  it('notifies the post author for a new comment without including comment text', async () => {
    const realtime = { publish: jest.fn() };
    const push = { send: jest.fn() };
    const dispatcher = new OutboxDispatcher(realtime, push);
    const event = {
      eventId: 'event-comment',
      eventName: 'MomentCommentCreated.v1' as const,
      occurredAt: '2030-01-01T00:00:00Z',
      postId: 'post',
      commentId: 'comment',
      authorUserId: 'commenter',
      recipientUserId: 'post-author',
    };

    await dispatcher.dispatch(event, 'realtime', ['post-author']);
    await dispatcher.dispatch(event, 'push', ['post-author']);

    expect(realtime.publish).toHaveBeenCalledWith({
      room: 'user:post-author',
      eventName: 'moment:comment-created',
      eventId: event.eventId,
      payload: event,
    });
    expect(push.send).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: 'post-author',
        title: 'New comment',
        data: {
          type: 'moment.comment',
          postId: 'post',
          commentId: 'comment',
          notificationId: event.eventId,
        },
      }),
    );
    expect(JSON.stringify(push.send.mock.calls)).not.toContain('text');
  });

  it('notifies the parent comment author for a reply and suppresses self-notifications', async () => {
    const push = { send: jest.fn() };
    const dispatcher = new OutboxDispatcher({ publish: jest.fn() }, push);
    const event = {
      eventId: 'event-reply',
      eventName: 'MomentCommentCreated.v1' as const,
      occurredAt: '2030-01-01T00:00:00Z',
      postId: 'post',
      commentId: 'reply',
      parentCommentId: 'parent',
      authorUserId: 'replier',
      recipientUserId: 'parent-author',
    };

    await dispatcher.dispatch(event, 'push', ['parent-author', 'replier']);
    expect(push.send).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: 'parent-author',
        title: 'New reply',
        data: {
          type: 'moment.comment_reply',
          postId: 'post',
          commentId: 'reply',
          notificationId: event.eventId,
        },
      }),
    );

    await dispatcher.dispatch(
      {
        ...event,
        authorUserId: 'parent-author',
        recipientUserId: 'parent-author',
      },
      'push',
      ['parent-author'],
    );
    expect(push.send).toHaveBeenCalledTimes(1);
  });
});

describe('OutboxDispatcher preference collection', () => {
  it('notifies the specified personal rooms so invited participants can refresh state', async () => {
    const realtime = { publish: jest.fn() };
    const push = { send: jest.fn() };
    const dispatcher = new OutboxDispatcher(realtime, push);
    const event = {
      eventId: '11111111-1111-4111-8111-111111111111',
      eventName: 'PreferenceCollectionChanged.v1' as const,
      occurredAt: '2026-12-01T00:00:00.000Z',
      meetupId: '22222222-2222-4222-8222-222222222222',
    };
    const recipient = '33333333-3333-4333-8333-333333333333';
    await dispatcher.dispatch(event, 'realtime', [recipient, recipient]);
    expect(realtime.publish).toHaveBeenCalledTimes(1);
    expect(realtime.publish).toHaveBeenCalledWith({
      room: `user:${recipient}`,
      eventName: event.eventName,
      eventId: event.eventId,
      payload: event,
    });
    expect(push.send).not.toHaveBeenCalled();
  });
});
