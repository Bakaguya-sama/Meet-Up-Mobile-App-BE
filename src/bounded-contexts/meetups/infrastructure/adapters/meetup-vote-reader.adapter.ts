import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import {
  MeetupVoteReader,
  type RunVoteSummary,
} from '../../application/public/meetup-vote-reader';
import { MeetupVoteEntity } from '../persistence/typeorm/entities/meetup-vote.typeorm-entity';

@Injectable()
export class TypeOrmMeetupVoteReader extends MeetupVoteReader {
  constructor(
    @InjectRepository(MeetupVoteEntity)
    private readonly votes: Repository<MeetupVoteEntity>,
  ) {
    super();
  }

  async getRunVoteSummary(
    meetupId: string,
    runId: string,
    viewerParticipantId: string | null,
  ): Promise<RunVoteSummary> {
    const rows = await this.votes.find({
      where: {
        meetupId: meetupId.toLowerCase(),
        runId: runId.toLowerCase(),
      },
    });
    const normalizedViewerId = viewerParticipantId?.toLowerCase() ?? null;
    const countsByPlaceId: Record<string, number> = {};
    let myVoteRecommendationPlaceId: string | null = null;
    for (const row of rows) {
      const placeId = row.recommendationPlaceId.toLowerCase();
      countsByPlaceId[placeId] = (countsByPlaceId[placeId] ?? 0) + 1;
      if (
        normalizedViewerId &&
        row.meetupParticipantId.toLowerCase() === normalizedViewerId
      ) {
        myVoteRecommendationPlaceId = row.recommendationPlaceId;
      }
    }
    return { countsByPlaceId, myVoteRecommendationPlaceId };
  }
}
