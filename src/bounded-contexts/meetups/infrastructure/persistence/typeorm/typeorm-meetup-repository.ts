import { preferenceTransaction } from '../../../../../infrastructure/database/typeorm/preference-transaction';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In, SelectQueryBuilder } from 'typeorm';
import { TypeOrmTransactionalOutbox } from '../../../../../infrastructure/outbox/persistence/typeorm-outbox.port';
import type {
  MeetupHistoryRecord,
  MeetupChatAccessState,
  MeetupStorePort,
  PreferenceConfirmationReceipt,
} from '../../../application/ports/persistence/meetup-store.port';
import type {
  Meetup,
  MeetupState,
} from '../../../domain/aggregates/meetup.aggregate';
import { MeetupError } from '../../../domain/errors/meetup.error';
import { MeetupTimePollEntity } from './entities/meetup-time-poll.typeorm-entity';
import { MeetupTimeOptionEntity } from './entities/meetup-time-option.typeorm-entity';
import { MeetupEntity } from './entities/meetup.typeorm-entity';
import { ParticipantEntity } from './entities/participant.typeorm-entity';
import { ParticipantPreferenceEntity } from './entities/participant-preference.typeorm-entity';
import { MeetupTypeOrmMapper } from './mappers/meetup.typeorm-mapper';
import { writeMeetupEvents } from './meetup-outbox';

@Injectable()
export class TypeOrmMeetupRepository implements MeetupStorePort {
  constructor(private readonly dataSource: DataSource) {}

  async insert(meetup: Meetup): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const rows = MeetupTypeOrmMapper.toPersistence(meetup.snapshot());
      await manager.insert(MeetupEntity, rows.meetup);
      if (rows.timePoll) {
        const { id, deadlineAt, options } = rows.timePoll;
        await manager.insert(MeetupTimePollEntity, {
          id,
          deadlineAt,
          meetupId: rows.meetup.id,
        });
        await manager.insert(
          MeetupTimeOptionEntity,
          options.map((option) => ({ ...option, pollId: id })),
        );
      }
      for (let offset = 0; offset < rows.participants.length; offset += 500) {
        await manager.insert(
          ParticipantEntity,
          rows.participants.slice(offset, offset + 500),
        );
      }
      if (rows.preferences.length > 0) {
        for (let offset = 0; offset < rows.preferences.length; offset += 500) {
          await manager.insert(
            ParticipantPreferenceEntity,
            rows.preferences.slice(offset, offset + 500),
          );
        }
      }
      await writeMeetupEvents(meetup, new TypeOrmTransactionalOutbox(manager));
    });
  }

  updateLocked(
    id: string,
    change: Parameters<MeetupStorePort['updateLocked']>[1],
  ) {
    return this.dataSource.transaction(async (manager) => {
      const row = await manager.findOne(MeetupEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row) throw new MeetupError('MEETUP_NOT_FOUND', 'Meetup not found');
      const { participants, preferences } =
        await this.participantsAndPreferences(manager, id);
      const originalPoll = await this.readTimePoll(manager, row);
      const meetup = MeetupTypeOrmMapper.toDomain(
        row,
        participants,
        preferences,
        originalPoll,
      );
      const changedAggregate = await preferenceTransaction.run(manager, () =>
        change(meetup, {
          findLatest: async (actorId, suggestionId) => {
            const participant = participants.find(
              (member) => member.userId === actorId,
            );
            const receipt = participant?.latestPreferenceConfirmation;
            if (
              receipt &&
              (!suggestionId || receipt.suggestionId === suggestionId)
            )
              return { ...receipt, actorId };
            if (!participant || !suggestionId || row.collectionCycle <= 1)
              return null;
            const [archived] = await manager.query<
              { receipt: Omit<PreferenceConfirmationReceipt, 'actorId'> }[]
            >(
              `SELECT latest_confirmation AS receipt FROM meetup_preference_history
                WHERE meetup_id = $1 AND participant_id = $2 AND latest_confirmation->>'suggestionId' = $3`,
              [id, participant.id, suggestionId],
            );
            return archived ? { ...archived.receipt, actorId } : null;
          },
          findCollectionStart: async (requestId) => {
            const poll = await manager.findOneBy(MeetupTimePollEntity, {
              meetupId: id,
              startRequestId: requestId,
            });
            return poll?.startRequestHash
              ? {
                  pollId: poll.id,
                  collectionCycle: poll.collectionCycle,
                  requestHash: poll.startRequestHash,
                  deadlineAt: poll.deadlineAt,
                }
              : null;
          },
          replaceLatest: async ({ actorId, ...receipt }) => {
            const result = await manager.update(
              ParticipantEntity,
              { meetupId: id, userId: actorId },
              { latestPreferenceConfirmation: receipt },
            );
            if (result.affected !== 1) {
              throw new MeetupError(
                'MEETUP_NOT_FOUND',
                'Participant not found',
              );
            }
          },
        }),
      );
      const state = meetup.snapshot();
      const replacement = meetup.pendingTimePollVoteReplacement();
      if (replacement) {
        const { pollId, participantId, optionIds } = replacement;
        await manager.query(
          'DELETE FROM meetup_time_votes WHERE poll_id = $1 AND participant_id = $2 AND NOT (option_id = ANY($3::uuid[]))',
          [pollId, participantId, optionIds],
        );
        await manager.query(
          `INSERT INTO meetup_time_votes (poll_id, meetup_id, participant_id, option_id)
           SELECT $1, $2, $3, option_id FROM unnest($4::uuid[]) AS option_id
           ON CONFLICT (poll_id, participant_id, option_id) DO NOTHING`,
          [pollId, id, participantId, optionIds],
        );
      }
      if (changedAggregate === false) return state;
      const poll = state.timePoll;
      if (poll?.collectionStart && poll.id !== originalPoll?.id) {
        await this.archivePreferences(manager, id, row.collectionCycle);
        await manager.insert(MeetupTimePollEntity, {
          id: poll.id,
          meetupId: id,
          collectionCycle: state.collectionCycle,
          deadlineAt: poll.deadlineAt,
          startRequestId: poll.collectionStart.requestId,
          startRequestHash: poll.collectionStart.requestHash,
        });
        await manager.insert(
          MeetupTimeOptionEntity,
          poll.options.map((option) => ({ ...option, pollId: poll.id })),
        );
      }
      if (poll?.closedAt && !originalPoll?.closedAt) {
        await manager.update(MeetupTimePollEntity, poll.id, {
          chosenOptionId: poll.chosenOptionId,
          closedAt: poll.closedAt,
          finalizationRequestHash: poll.finalizationRequestHash,
        });
      }
      const rows = MeetupTypeOrmMapper.toPersistence(state);
      await manager.update(MeetupEntity, id, rows.meetup);
      const changedIds = new Set(
        meetup
          .pendingEvents()
          .filter(
            (event) =>
              event.name === 'MeetupMemberChanged' ||
              event.name === 'PreferenceUpdated',
          )
          .map((event) => event.userId),
      );
      const changed = rows.participants.filter((p) => changedIds.has(p.userId));
      for (let offset = 0; offset < changed.length; offset += 500) {
        await manager.upsert(
          ParticipantEntity,
          changed.slice(offset, offset + 500),
          ['meetupId', 'userId'],
        );
      }
      const preferenceEvents = meetup
        .pendingEvents()
        .filter((event) => event.name === 'PreferenceUpdated');
      if (preferenceEvents.length > 0) {
        const changedParticipantIds = new Set(
          preferenceEvents.map((e) => e.participantId!).filter(Boolean),
        );
        for (const participantId of changedParticipantIds) {
          await manager.delete(ParticipantPreferenceEntity, {
            meetupParticipantId: participantId,
          });
          const newPrefs = rows.preferences.filter(
            (p) => p.meetupParticipantId === participantId,
          );
          if (newPrefs.length > 0) {
            for (let offset = 0; offset < newPrefs.length; offset += 500) {
              await manager.insert(
                ParticipantPreferenceEntity,
                newPrefs.slice(offset, offset + 500),
              );
            }
          }
        }
      }
      await writeMeetupEvents(meetup, new TypeOrmTransactionalOutbox(manager));
      return state;
    });
  }

  private async archivePreferences(
    manager: EntityManager,
    meetupId: string,
    collectionCycle: number,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO meetup_preference_history (meetup_id, participant_id, collection_cycle, input, latest_confirmation)
       SELECT member.meetup_id, member.id, $2, jsonb_build_object(
         'budgetVnd', member.budget_vnd, 'maxTravelSeconds', member.max_travel_seconds,
         'travelMode', member.travel_mode, 'preferences', COALESCE((
           SELECT jsonb_agg(jsonb_build_object('activityTagId', pref.activity_tag_id, 'level', pref.level,
             'source', pref.source, 'updatedAt', pref.updated_at) ORDER BY pref.activity_tag_id)
           FROM meetup_participant_preferences pref WHERE pref.meetup_participant_id = member.id
         ), '[]'::jsonb)), member.latest_preference_confirmation
       FROM meetup_participants member WHERE member.meetup_id = $1`,
      [meetupId, collectionCycle],
    );
    await manager.query(
      `DELETE FROM meetup_participant_preferences prefs USING meetup_participants member
        WHERE prefs.meetup_participant_id = member.id AND member.meetup_id = $1`,
      [meetupId],
    );
    await manager.query(
      `UPDATE meetup_participants SET budget_vnd = NULL, max_travel_seconds = NULL, travel_mode = NULL,
          latest_preference_confirmation = NULL WHERE meetup_id = $1`,
      [meetupId],
    );
  }

  findVisible(id: string, actorId: string) {
    // One consistent read snapshot prevents mixing stale membership with new details.
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const row = await this.visibleQuery(manager, actorId)
        .andWhere('meetup.id = :id', { id })
        .getOne();
      if (!row) return null;
      const { participants, preferences } =
        await this.participantsAndPreferences(manager, id);
      const poll = await this.readTimePoll(manager, row);
      const state = MeetupTypeOrmMapper.toDomain(
        row,
        participants,
        preferences,
        poll,
      ).snapshot();
      if (!poll) return state;
      const organizer = row.organizerId === actorId.toLowerCase();
      const caller = participants.find(
        (member) => member.userId === actorId.toLowerCase(),
      );
      const votes: { optionId: string; count: number; mine: boolean }[] =
        await manager.query(
          `SELECT vote.option_id AS "optionId", COUNT(*)::int AS count,
                bool_or(vote.participant_id = $2::uuid) AS mine
           FROM meetup_time_votes vote
           JOIN meetup_participants member ON member.id = vote.participant_id
          WHERE vote.poll_id = $1 AND member.status = 'accepted'
            AND ($3::boolean OR vote.participant_id = $2::uuid)
          GROUP BY vote.option_id`,
          [poll.id, caller?.id ?? null, organizer],
        );
      return {
        ...state,
        timePollVotes: {
          myOptionIds: votes
            .filter((vote) => vote.mine)
            .map((vote) => vote.optionId),
          ...(organizer && {
            counts: Object.fromEntries(
              votes.map((vote) => [vote.optionId, vote.count]),
            ),
          }),
        },
      };
    });
  }

  readPreferenceSnapshot<T>(work: () => Promise<T>): Promise<T> {
    if (preferenceTransaction.getStore()) return work();
    return this.dataSource.transaction('REPEATABLE READ', (manager) =>
      preferenceTransaction.run(manager, work),
    );
  }
  findById(id: string): Promise<MeetupState | null> {
    const read = async (manager: EntityManager) => {
      const row = await manager.findOne(MeetupEntity, { where: { id } });
      if (!row) return null;
      const { participants, preferences } =
        await this.participantsAndPreferences(manager, id);
      return MeetupTypeOrmMapper.toDomain(
        row,
        participants,
        preferences,
        await this.readTimePoll(manager, row),
      ).snapshot();
    };
    const manager = preferenceTransaction.getStore();
    return manager
      ? read(manager)
      : this.dataSource.transaction('REPEATABLE READ', read);
  }

  private async readTimePoll(manager: EntityManager, meetup: MeetupEntity) {
    const poll = await manager.findOneBy(MeetupTimePollEntity, {
      meetupId: meetup.id,
      collectionCycle: meetup.collectionCycle ?? 1,
    });
    if (!poll) return undefined;
    const options = await manager.find(MeetupTimeOptionEntity, {
      where: { pollId: poll.id },
      order: { scheduledAt: 'ASC' },
    });
    return {
      id: poll.id,
      deadlineAt: poll.deadlineAt,
      ...(poll.closedAt && {
        closedAt: poll.closedAt,
        chosenOptionId: poll.chosenOptionId,
        finalizationRequestHash: poll.finalizationRequestHash,
      }),
      options: options.map(({ id, scheduledAt }) => ({ id, scheduledAt })),
    };
  }

  async listVisible(input: {
    actorId: string;
    offset: number;
    limit: number;
    query?: string;
    placeTypes?: string[];
  }) {
    const queryBuilder = this.visibleQuery(
      this.dataSource.manager,
      input.actorId,
    );
    this.applyListFilters(queryBuilder, input, 'list');
    const [items, total] = await queryBuilder
      .orderBy('meetup.createdAt', 'DESC')
      .addOrderBy('meetup.id', 'DESC')
      .offset(input.offset)
      .limit(input.limit)
      .getManyAndCount();
    return { items, total };
  }

  async listFinishedHistory(input: {
    actorId: string;
    offset: number;
    limit: number;
    query?: string;
    placeTypes?: string[];
  }) {
    const queryBuilder = this.dataSource.manager
      .getRepository(MeetupEntity)
      .createQueryBuilder('meetup')
      .innerJoin(
        ParticipantEntity,
        'membership',
        'membership.meetupId = meetup.id AND membership.userId = :actorId AND membership.status = :accepted',
        { actorId: input.actorId, accepted: 'accepted' },
      )
      .select([
        'meetup.id',
        'meetup.title',
        'meetup.description',
        'meetup.placeType',
        'meetup.scheduledAt',
        'meetup.finishedAt',
        'meetup.placeSelectionMode',
        'meetup.directPlace',
        'meetup.chosenRunId',
        'meetup.chosenRecommendationPlaceId',
      ])
      .where('meetup.status = :finished', { finished: 'finished' })
      .andWhere(
        'meetup.finishedAt IS NOT NULL AND meetup.scheduledAt IS NOT NULL',
      )
      .andWhere(
        '((meetup.chosenRunId IS NOT NULL AND meetup.chosenRecommendationPlaceId IS NOT NULL) OR (meetup.placeSelectionMode = :direct AND meetup.directPlace IS NOT NULL AND meetup.chosenAt IS NOT NULL))',
        { direct: 'DIRECT' },
      );

    this.applyListFilters(queryBuilder, input, 'history');

    const [rows, total] = await queryBuilder
      .orderBy('meetup.finishedAt', 'DESC')
      .addOrderBy('meetup.id', 'DESC')
      .offset(input.offset)
      .limit(input.limit)
      .getManyAndCount();
    const items: MeetupHistoryRecord[] = rows.flatMap((row) => {
      if (!row.finishedAt || !row.scheduledAt) {
        return [];
      }
      return [
        {
          id: row.id,
          title: row.title,
          description: row.description,
          placeType: row.placeType,
          placeSelectionMode: row.placeSelectionMode,
          directPlace: row.directPlace,
          scheduledAt: row.scheduledAt,
          finishedAt: row.finishedAt,
          chosenRunId: row.chosenRunId,
          chosenRecommendationPlaceId: row.chosenRecommendationPlaceId,
        },
      ];
    });
    return { items, total };
  }

  async areAcceptedInActiveMeetup(
    meetupId: string,
    userIds: string[],
  ): Promise<boolean> {
    const ids = [...new Set(userIds)];
    if (!ids.length) return false;
    const count = await this.dataSource
      .getRepository(ParticipantEntity)
      .createQueryBuilder('participant')
      .innerJoin(MeetupEntity, 'meetup', 'meetup.id = participant.meetupId')
      .where('meetup.id = :meetupId', { meetupId })
      .andWhere('meetup.status IN (:...active)', {
        active: ['inviting', 'choosing', 'selected'],
      })
      .andWhere('participant.userId IN (:...ids)', { ids })
      .andWhere('participant.status = :accepted', { accepted: 'accepted' })
      .getCount();
    return count === ids.length;
  }

  async areAcceptedInMomentMeetup(
    meetupId: string,
    userIds: string[],
  ): Promise<boolean> {
    const ids = [...new Set(userIds)];
    if (!ids.length) return false;
    const count = await this.dataSource
      .getRepository(ParticipantEntity)
      .createQueryBuilder('participant')
      .innerJoin(MeetupEntity, 'meetup', 'meetup.id = participant.meetupId')
      .where('meetup.id = :meetupId', { meetupId })
      .andWhere('meetup.status IN (:...statuses)', {
        statuses: ['selected', 'finished'],
      })
      .andWhere('participant.userId IN (:...ids)', { ids })
      .andWhere('participant.status = :accepted', { accepted: 'accepted' })
      .getCount();
    return count === ids.length;
  }

  async findAcceptedParticipantId(
    meetupId: string,
    userId: string,
  ): Promise<string | null> {
    const row = await this.dataSource
      .getRepository(ParticipantEntity)
      .createQueryBuilder('participant')
      .innerJoin(MeetupEntity, 'meetup', 'meetup.id = participant.meetupId')
      .select('participant.id', 'id')
      .where('meetup.id = :meetupId', { meetupId })
      .andWhere('meetup.status IN (:...active)', {
        active: ['inviting', 'choosing', 'selected'],
      })
      .andWhere('participant.userId = :userId', { userId })
      .andWhere('participant.status = :accepted', { accepted: 'accepted' })
      .getRawOne<{ id: string }>();
    return row?.id ?? null;
  }

  async getChatAccess(
    meetupId: string,
    userId: string,
  ): Promise<MeetupChatAccessState | null> {
    const row = await this.dataSource
      .getRepository(ParticipantEntity)
      .createQueryBuilder('participant')
      .innerJoin(MeetupEntity, 'meetup', 'meetup.id = participant.meetupId')
      .select('participant.status', 'participant_status')
      .addSelect('participant.leftAt', 'participant_left_at')
      .addSelect('meetup.status', 'meetup_status')
      .where('meetup.id = :meetupId', { meetupId })
      .andWhere('participant.userId = :userId', { userId })
      .getRawOne<{
        participant_status: string;
        participant_left_at: Date | null;
        meetup_status: string;
      }>();
    if (!row) return null;

    const active = ['inviting', 'choosing', 'selected'].includes(
      row.meetup_status,
    );
    if (active && row.participant_status === 'accepted') {
      return { canSend: true };
    }
    if (
      ['left', 'removed'].includes(row.participant_status) &&
      row.participant_left_at
    ) {
      return {
        canSend: false,
        historyVisibleUntil: new Date(row.participant_left_at),
      };
    }
    return null;
  }

  async listActiveChatRecipientIds(meetupId: string): Promise<string[]> {
    const rows = await this.dataSource
      .getRepository(ParticipantEntity)
      .createQueryBuilder('participant')
      .innerJoin(MeetupEntity, 'meetup', 'meetup.id = participant.meetupId')
      .select('participant.userId', 'user_id')
      .where('meetup.id = :meetupId', { meetupId })
      .andWhere('meetup.status IN (:...active)', {
        active: ['inviting', 'choosing', 'selected'],
      })
      .andWhere('participant.status = :accepted', { accepted: 'accepted' })
      .orderBy('participant.userId', 'ASC')
      .getRawMany<{ user_id: string }>();
    return rows.map((row) => row.user_id);
  }

  private applyListFilters(
    queryBuilder: SelectQueryBuilder<MeetupEntity>,
    filters: { query?: string; placeTypes?: string[] },
    prefix: string,
  ) {
    if (filters.query) {
      const pattern = `%${filters.query.replace(/[\\%_]/g, '\\$&')}%`;
      const queryParam = `${prefix}QueryPattern`;
      queryBuilder.andWhere(`meetup.title ILIKE :${queryParam}`, {
        [queryParam]: pattern,
      });
    }
    if (filters.placeTypes && filters.placeTypes.length > 0) {
      const placeTypesParam = `${prefix}PlaceTypes`;
      queryBuilder.andWhere(`meetup.placeType IN (:...${placeTypesParam})`, {
        [placeTypesParam]: filters.placeTypes,
      });
    }
  }

  private visibleQuery(manager: EntityManager, actorId: string) {
    return manager
      .getRepository(MeetupEntity)
      .createQueryBuilder('meetup')
      .innerJoin(
        ParticipantEntity,
        'membership',
        'membership.meetupId = meetup.id AND membership.userId = :actorId',
        { actorId },
      )
      .where('membership.status IN (:...visible)', {
        visible: ['invited', 'accepted'],
      });
  }

  private async participantsAndPreferences(
    manager: EntityManager,
    meetupId: string,
  ) {
    const participants = await manager.find(ParticipantEntity, {
      where: { meetupId },
      order: { id: 'ASC' },
    });
    const participantIds = participants.map((p) => p.id);
    const preferences = participantIds.length
      ? await manager.find(ParticipantPreferenceEntity, {
          where: { meetupParticipantId: In(participantIds) },
        })
      : [];
    return { participants, preferences };
  }
}
