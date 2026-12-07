import {
  ArrayUnique,
  IsArray,
  IsInt,
  IsISO8601,
  IsUUID,
  Matches,
  Min,
  ValidateIf,
} from 'class-validator';

const timezoneOffset = /T.*(?:Z|[+-]\d{2}:\d{2})$/;

export class ReplaceTimePollVotesRequest {
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  optionIds: string[];
}

class TimePollDeadlineAdjustmentsRequest {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
  @Matches(timezoneOffset)
  invitationDeadlineAt?: string;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsISO8601({ strict: true })
  @Matches(timezoneOffset)
  voteDeadlineAt?: string | null;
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
