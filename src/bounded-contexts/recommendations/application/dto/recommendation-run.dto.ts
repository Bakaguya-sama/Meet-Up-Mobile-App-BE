import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDefined,
  IsBoolean,
  ValidateIf,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  WEATHER_POLICIES,
  type WeatherPolicy,
} from '../../domain/recommendation-run';

export class RecommendationFiltersRequest {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @ArrayUnique()
  @Matches(/^[a-z][a-z0-9_]{0,99}$/, { each: true })
  categories?: string[];

  @IsIn(['ANY', 'OPEN_AT_REQUEST_TIME', 'OPEN_AT_SCHEDULED_TIME'])
  openingFilter: 'ANY' | 'OPEN_AT_REQUEST_TIME' | 'OPEN_AT_SCHEDULED_TIME';

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(WEATHER_POLICIES)
  weatherPolicy?: WeatherPolicy;

  @IsInt()
  @Min(1)
  @Max(10_000)
  radiusMeters: number;
}

export class CreateRecommendationRunRequest {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  refresh?: boolean;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  expectedScheduleRevision?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  expectedCollectionCycle?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  expectedPreferenceRound?: number;
  @IsOptional()
  @IsIn(['group_preferences'])
  categoryMode?: 'group_preferences';

  @IsOptional()
  @IsUUID('4')
  requestId?: string;

  @IsInt()
  @Min(1)
  @Max(5)
  topK: number;

  @IsDefined()
  @ValidateNested()
  @Type(() => RecommendationFiltersRequest)
  filters: RecommendationFiltersRequest;
}
