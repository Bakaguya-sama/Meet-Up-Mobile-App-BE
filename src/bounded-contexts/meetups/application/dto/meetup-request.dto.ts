import {
  GOOGLE_PLACE_ID,
  PLACE_SELECTION_MODES,
  type PlaceSelectionMode,
} from '../../domain/value-objects/selected-place';
import {
  MEETUP_TRAVEL_MODES,
  type MeetupTravelMode,
} from '../../domain/value-objects/travel-mode';
import { MAX_TRAVEL_SECONDS } from '../../domain/value-objects/travel-limit';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBase64,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsISO8601,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const trimToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;
const optional = (_: unknown, value: unknown) => value !== undefined;
const MAX_FILTER_PLACE_TYPES = 25;

const parsePlaceTypes = ({ value }: { value: unknown }): unknown => {
  if (value === undefined || value === null) return undefined;
  let parts: string[];
  if (typeof value === 'string') {
    parts = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  } else if (Array.isArray(value)) {
    const rawItems: unknown[] = value;
    const stringItems: string[] = [];
    for (const item of rawItems) {
      if (typeof item !== 'string') return rawItems;
      stringItems.push(item);
    }
    parts = stringItems
      .flatMap((item) => item.split(','))
      .map((item) => item.trim())
      .filter(Boolean);
  } else {
    return value;
  }
  if (parts.length > MAX_FILTER_PLACE_TYPES) return parts;
  return parts.length > 0 ? [...new Set(parts)] : undefined;
};

export class InviteParticipantsRequest {
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((id: unknown) =>
          typeof id === 'string' ? id.toLowerCase() : id,
        )
      : value,
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  inviteeIds: string[];
}

const timezoneOffset = /T.*(?:Z|[+-]\d{2}:\d{2})$/;

export class SelectedPlaceRequest {
  @IsIn(['GOOGLE_PLACES'])
  provider: 'GOOGLE_PLACES';

  @IsString()
  @Matches(GOOGLE_PLACE_ID)
  placeId: string;
}

export class MeetupTimePollRequest {
  @ValidateIf(optional)
  @IsISO8601({ strict: true })
  @Matches(timezoneOffset)
  deadlineAt?: string;

  @IsArray()
  @ArrayMinSize(2)
  @IsISO8601({ strict: true }, { each: true })
  @Matches(timezoneOffset, { each: true })
  options: string[];
}

export class CreateMeetupRequest extends InviteParticipantsRequest {
  @ValidateIf(optional)
  @IsIn(PLACE_SELECTION_MODES)
  placeSelectionMode?: PlaceSelectionMode;

  @ValidateIf(optional)
  @IsObject()
  @ValidateNested()
  @Type(() => SelectedPlaceRequest)
  selectedPlace?: SelectedPlaceRequest;

  @Transform(trim)
  @IsString()
  @Length(1, 150)
  title: string;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ValidateIf(optional)
  @IsISO8601({ strict: true })
  @Matches(timezoneOffset)
  scheduledAt?: string;

  @ValidateIf(optional)
  @IsObject()
  @ValidateNested()
  @Type(() => MeetupTimePollRequest)
  timePoll?: MeetupTimePollRequest;

  @ValidateIf(optional)
  @IsISO8601({ strict: true })
  @Matches(timezoneOffset)
  preferenceDeadlineAt?: string;

  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  invitationDeadlineAt: string;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  voteDeadlineAt?: string | null;

  @ValidateIf(
    (input: CreateMeetupRequest, value: unknown) =>
      input.placeSelectionMode !== 'DIRECT' || value !== undefined,
  )
  @IsInt()
  @Min(100)
  @Max(50000)
  searchRadiusM?: number;

  @ValidateIf(
    (input: CreateMeetupRequest, value: unknown) =>
      input.placeSelectionMode !== 'DIRECT' || value !== undefined,
  )
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{0,99}$/)
  placeType?: string;
}

export class UpdateMeetupRequest {
  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  title?: string;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ValidateIf(optional)
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  scheduledAt?: string;

  @ValidateIf(optional)
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  invitationDeadlineAt?: string;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  voteDeadlineAt?: string | null;

  @ValidateIf(optional)
  @IsInt()
  @Min(100)
  @Max(50000)
  searchRadiusM?: number;

  @ValidateIf(optional)
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{0,99}$/)
  placeType?: string;
}

export class MeetupPageRequest {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000)
  offset: number = 0;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}

export class MeetupFilterQueryRequest extends MeetupPageRequest {
  @Transform(trimToUndefined)
  @ValidateIf(optional)
  @IsString()
  @MaxLength(150)
  q?: string;

  @Transform(trimToUndefined)
  @ValidateIf(optional)
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{0,99}$/)
  placeType?: string;

  @Transform(parsePlaceTypes)
  @ValidateIf(optional)
  @IsArray()
  @ArrayMaxSize(MAX_FILTER_PLACE_TYPES)
  @IsString({ each: true })
  @Matches(/^[a-z][a-z0-9_]{0,99}$/, { each: true })
  placeTypes?: string[];
}

export class MeetupHistoryQueryRequest extends MeetupFilterQueryRequest {}

export function resolveMeetupPlaceTypesFilter(
  query: Pick<MeetupFilterQueryRequest, 'placeType' | 'placeTypes'>,
): string[] | undefined {
  const merged = [
    ...(query.placeType ? [query.placeType] : []),
    ...(query.placeTypes ?? []),
  ];
  return merged.length > 0 ? [...new Set(merged)] : undefined;
}

export class PreferenceTagInput {
  @IsInt()
  @Min(1)
  activityTagId: number;

  @IsIn(['high', 'normal', 'avoid'])
  level: 'high' | 'normal' | 'avoid';
}

class PreferenceWriteScope {
  @ValidateIf(optional)
  @IsInt()
  @Min(1)
  expectedCollectionCycle?: number;

  @ValidateIf(optional)
  @IsInt()
  @Min(1)
  expectedPreferenceRound?: number;
}

export class SetMeetupPreferencesRequest extends PreferenceWriteScope {
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique((item: PreferenceTagInput | null) => item?.activityTagId)
  @ValidateNested({ each: true })
  @Type(() => PreferenceTagInput)
  preferences: PreferenceTagInput[];

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  budgetVnd?: number | null;

  @ValidateIf((_, value: unknown) => value != null)
  @IsInt()
  @Min(1)
  @Max(MAX_TRAVEL_SECONDS)
  maxTravelSeconds?: number | null;

  @ValidateIf((_, value: unknown) => value != null)
  @IsIn(MEETUP_TRAVEL_MODES)
  travelMode?: MeetupTravelMode | null;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID('all')
  aiSuggestionId?: string;

  @ValidateIf(optional)
  @IsInt()
  @Min(0)
  aiSuggestionRevision?: number;
}

export class SuggestMeetupPreferencesRequest extends PreferenceWriteScope {
  @ValidateIf(optional)
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  message?: string;

  @ValidateIf(optional)
  @IsUUID('all')
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  suggestionId?: string;

  @ValidateIf(optional)
  @IsInt()
  @Min(0)
  revision?: number;

  @ValidateIf(optional)
  @IsBoolean()
  skipBudget?: boolean;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBase64()
  @MaxLength(2_800_000)
  audioBase64?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn([
    'audio/wav',
    'audio/mp3',
    'audio/mpeg',
    'audio/ogg',
    'audio/webm',
    'audio/flac',
    'audio/aac',
    'audio/m4a',
  ])
  audioMimeType?: string;
}

export class CastMeetupVoteRequest {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID('all')
  recommendationPlaceId: string;
}

export class FinalizeMeetupRequest {
  @ValidateIf(optional)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID('all')
  recommendationPlaceId?: string;
}
