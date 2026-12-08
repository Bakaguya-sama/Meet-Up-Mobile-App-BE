import {
  ArrayUnique,
  ArrayMinSize,
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsUUID,
  Matches,
  Min,
  ValidateIf,
} from 'class-validator';

const timezoneOffset = /T.*(?:Z|[+-]\d{2}:\d{2})$/;

export class MeetupCollectionRequest {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  expectedCollectionCycle?: number;
}

export class ReplaceTimePollVotesRequest extends MeetupCollectionRequest {
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  optionIds: string[];
}

class TimePollDeadlineAdjustmentsRequest extends MeetupCollectionRequest {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
  @Matches(timezoneOffset)
  invitationDeadlineAt?: string;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsISO8601({ strict: true })
  @Matches(timezoneOffset)
  voteDeadlineAt?: string | null;
}

export class ChangeMeetupScheduleRequest extends TimePollDeadlineAdjustmentsRequest {
  @IsInt()
  @Min(0)
  expectedScheduleRevision: number;

  @IsISO8601({ strict: true })
  @Matches(timezoneOffset)
  scheduledAt: string;
}

export class StartNewMeetupCollectionRequest {
  @IsInt()
  @Min(0)
  expectedScheduleRevision: number;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(10)
  @IsISO8601({ strict: true }, { each: true })
  @Matches(timezoneOffset, { each: true })
  options: string[];

  @IsISO8601({ strict: true })
  @Matches(timezoneOffset)
  preferenceDeadlineAt: string;
}

export class FinalizeTimePollRequest extends TimePollDeadlineAdjustmentsRequest {
  @IsUUID()
  optionId: string;
}

export class ClosePreferenceCollectionEarlyRequest extends TimePollDeadlineAdjustmentsRequest {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID()
  optionId?: string;

  @IsInt()
  @Min(1)
  expectedRound: number;
}
