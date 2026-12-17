import { Transform } from 'class-transformer';
import { IsInt, IsString, Length, Max, Min, ValidateIf } from 'class-validator';

export class SearchPlacesRequest {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 250)
  query: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(20)
  pageSize?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @Length(1, 4000)
  pageToken?: string;
}
