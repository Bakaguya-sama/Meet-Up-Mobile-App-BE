import { Inject, Injectable, Optional } from '@nestjs/common';
import type { IntegrationEvent } from '../../shared-kernel/application/integration-event.contract';
import {
  PUSH_NOTIFICATION,
  PushDeliveryInProgressError,
  type PushNotificationPort,
} from '../../bounded-contexts/notifications/application/ports/push-notification.port';
import {
  REALTIME_PUBLISHER,
  type RealtimePublisherPort,
  realtimeRooms,
} from '../../shared-kernel/application/realtime-publisher.port';
import { ChatNotificationReader } from '../../bounded-contexts/chat/application/public/chat-notification-reader';
import { MeetupMembershipReader } from '../../bounded-contexts/meetups/application/public/meetup-membership-reader';
import { MeetupScheduleReader } from '../../bounded-contexts/meetups/application/public/meetup-schedule-reader';
import type { OutboxDestination } from '../../shared-kernel/application/outbox.port';

@Injectable()
export class OutboxDispatcher {
  constructor(
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisherPort,
    @Inject(PUSH_NOTIFICATION)
    private readonly push: PushNotificationPort,
    @Optional() private readonly schedules?: MeetupScheduleReader,
    @Optional() private readonly memberships?: MeetupMembershipReader,
    @Optional() private readonly chats?: ChatNotificationReader,
  ) {}

  async dispatch(
    event: IntegrationEvent,
    destination: OutboxDestination,
    recipientIds: string[],
  ): Promise<void | string> {
    if (destination === 'realtime') {
      if (
        [
          'MeetupChatMessageCreated.v1',
          'DirectChatMessageCreated.v1',
          'MomentCommentCreated.v1',
        ].includes(event.eventName)
      ) {
        for (const recipientId of new Set(recipientIds)) {
          await this.realtime.publish({
            room: realtimeRooms.user(recipientId),
            eventName:
              event.eventName === 'MeetupChatMessageCreated.v1'
                ? 'meetup:chat-message'
                : event.eventName === 'DirectChatMessageCreated.v1'
                  ? 'direct:chat-message'
                  : 'moment:comment-created',
            eventId: event.eventId,
            payload: event,
          });
        }
        return;
      }
      if (
        [
          'MeetupCreated.v1',
          'MeetupUpdated.v1',
          'MeetupTimeConfirmed.v1',
          'MeetupScheduleChanged.v1',
          'MeetupCancelled.v1',
          'MeetupFinished.v1',
          'MeetupMemberChanged.v1',
          'PreferenceUpdated.v1',
          'PreferenceCollectionChanged.v1',
          'MeetupInviteLinkAccepted.v1',
        ].includes(event.eventName) &&
        recipientIds.length > 0
      ) {
        // Invited users have personal rooms, but cannot join the accepted-only meetup room.
        // Explicit recipients also avoid broadcasting to sockets left in an old meetup room.
        for (const recipientId of new Set(recipientIds)) {
          await this.realtime.publish({
            room: realtimeRooms.user(recipientId),
            eventName: event.eventName,
            eventId: event.eventId,
            payload: event,
          });
        }
        return;
      }
      const room = roomForEvent(event);
      await this.realtime.publish({
        room,
        eventName: event.eventName,
        eventId: event.eventId,
        payload: event,
      });
      return;
    }

    const scheduled = event.eventName === 'MeetupReminderDue.v1';
    const meetupChat = event.eventName === 'MeetupChatMessageCreated.v1';
    const directChat = event.eventName === 'DirectChatMessageCreated.v1';
    const momentComment = event.eventName === 'MomentCommentCreated.v1';
    let recipients = [...new Set(recipientIds)];
    if (scheduled) {
      if (!this.schedules)
        throw new Error('Meetup reminder reader is unavailable');
      const current = await this.schedules.reminderRecipients(
        event,
        new Date(),
      );
      if (current.reason) return current.reason;
      recipients = current.recipients;
    }
    if (meetupChat) {
      if (!this.memberships)
        throw new Error('Meetup chat membership reader is unavailable');
      const active = new Set(
        await this.memberships.listActiveChatRecipientIds(event.meetupId),
      );
      recipients = recipients.filter(
        (id) => id !== event.senderUserId && active.has(id),
      );
    }
    if (directChat) {
      if (!this.chats) throw new Error('Direct chat reader is unavailable');
      if (
        !recipients.includes(event.recipientUserId) ||
        event.recipientUserId === event.senderUserId ||
        !(await this.chats.canNotifyDirect(event))
      )
        return 'Direct chat recipient no longer eligible';
      recipients = [event.recipientUserId];
    }
    if (momentComment) {
      if (
        !recipients.includes(event.recipientUserId) ||
        event.recipientUserId === event.authorUserId
      )
        return 'Moment comment recipient is not eligible';
      recipients = [event.recipientUserId];
    }
    const notification = pushContent(event);
    const trackDevices =
      scheduled ||
      meetupChat ||
      directChat ||
      momentComment ||
      event.eventName === 'MeetupTimeConfirmed.v1' ||
      event.eventName === 'MeetupScheduleChanged.v1';
    const results = await Promise.allSettled(
      recipients.map((recipientId) =>
        this.push.send({
          recipientId,
          ...notification,
          eventId: event.eventId,
          ...(trackDevices && { trackDevices }),
        }),
      ),
    );
    if (
      results.some(
        (result) =>
          result.status === 'rejected' &&
          result.reason instanceof PushDeliveryInProgressError,
      )
    ) {
      throw new PushDeliveryInProgressError();
    }
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  }
}

function pushContent(event: IntegrationEvent) {
  switch (event.eventName) {
    case 'MeetupTimeConfirmed.v1':
      return {
        title: 'Meetup time confirmed',
        body: 'Open the meetup to see the confirmed time.',
        data: {
          type: 'meetup.time_confirmed',
          meetupId: event.meetupId,
          notificationId: event.eventId,
        },
      };
    case 'MeetupScheduleChanged.v1':
      return {
        title: 'Meetup time changed',
        body: 'Open the meetup to see the new time.',
        data: {
          type: 'meetup.schedule_changed',
          meetupId: event.meetupId,
          notificationId: event.eventId,
        },
      };
    case 'MeetupReminderDue.v1':
      return {
        title: 'Your meetup is coming up',
        body: 'Open the meetup to see the time and location.',
        data: {
          type: 'meetup.reminder',
          meetupId: event.meetupId,
          notificationId: event.eventId,
        },
      };
    case 'MeetupChatMessageCreated.v1':
      return {
        title: 'New meetup message',
        body: 'Open the chat to read the message.',

        data: {
          type: 'chat.meetup_message',
          meetupId: event.meetupId,
          conversationId: event.conversationId,
          messageId: event.messageId,
          notificationId: event.eventId,
        },
      };
    case 'DirectChatMessageCreated.v1':
      return {
        title: 'New message',
        body: 'Open the chat to read the message.',

        data: {
          type: 'chat.direct_message',
          peerId: event.senderUserId,
          conversationId: event.conversationId,
          messageId: event.messageId,
          notificationId: event.eventId,
        },
      };
    case 'MomentCommentCreated.v1':
      return {
        title: event.parentCommentId ? 'New reply' : 'New comment',
        body: event.parentCommentId
          ? 'Someone replied to your comment.'
          : 'Someone commented on your post.',
        data: {
          type: event.parentCommentId
            ? 'moment.comment_reply'
            : 'moment.comment',
          postId: event.postId,
          commentId: event.commentId,
          notificationId: event.eventId,
        },
      };
    case 'MeetupFinalized.v2':
    case 'MeetupFinalized.v1':
      return {
        title: 'Meetup finalized',
        body: 'A place has been finalized for your meetup.',
        data: {
          type: 'meetup.finalized',
          meetupId: event.meetupId,
          ...(event.eventName === 'MeetupFinalized.v1' && {
            placeId: event.placeId,
          }),
        },
      };
    case 'MeetupCreated.v1':
      return {
        title: 'Meetup invitation',
        body: 'You have been invited to a meetup.',
        data: { type: 'meetup.invited', meetupId: event.meetupId },
      };
    case 'MeetupMemberChanged.v1':
      if (event.membershipStatus === 'invited')
        return {
          title: 'Meetup invitation',
          body: 'You have been invited to a meetup.',
          data: { type: 'meetup.invited', meetupId: event.meetupId },
        };
      break;
    case 'MeetupUpdated.v1':
      return {
        title: 'Meetup updated',
        body: 'Your meetup details have changed.',
        data: { type: 'meetup.updated', meetupId: event.meetupId },
      };
    case 'MeetupCancelled.v1':
      return {
        title: 'Meetup cancelled',
        body: 'Your meetup has been cancelled.',
        data: { type: 'meetup.cancelled', meetupId: event.meetupId },
      };
    case 'NearbyFriendDetected.v1':
      return {
        title: 'Friend nearby',
        body: 'A friend is nearby. You can create a new meetup.',
        data: { type: 'nearby.friend', friendId: event.friendId },
      };
  }
  throw new Error(`Push delivery is not configured for ${event.eventName}`);
}

function roomForEvent(event: IntegrationEvent): string {
  if (event.eventName === 'NearbyFriendDetected.v1') {
    throw new Error('NearbyFriendDetected.v1 only supports push delivery');
  }
  if (event.eventName === 'DirectChatMessageCreated.v1') {
    return realtimeRooms.user(event.senderUserId);
  }
  if (event.eventName === 'LocationUpdated.v1') {
    return event.meetupId
      ? realtimeRooms.meetup(event.meetupId)
      : realtimeRooms.user(event.ownerId);
  }
  if (event.eventName === 'MomentCommentCreated.v1') {
    return realtimeRooms.user(event.authorUserId);
  }

  return realtimeRooms.meetup(event.meetupId);
}
