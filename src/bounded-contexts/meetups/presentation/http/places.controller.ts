import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiTags,
  type ApiResponseSchemaHost,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AccessTokenGuard } from '../../../../presentation/http/guards/access-token.guard';
import { RolesGuard } from '../../../../presentation/http/guards/roles.guard';
import { Roles } from '../../../../presentation/http/decorators/roles.decorator';
import { SearchPlacesRequest } from '../../application/dto/place-search.dto';
import {
  PLACE_DIRECTORY,
  type PlaceDirectoryPort,
} from '../../application/ports/place-directory.port';
import { MeetupError } from '../../domain/errors/meetup.error';
import { GOOGLE_PLACE_ID } from '../../domain/value-objects/selected-place';

class PlaceLookupThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const user = req.user as { id?: string } | undefined;
    return user?.id ? Promise.resolve(user.id) : super.getTracker(req);
  }
}

const placeSchema = {
  type: 'object',
  required: ['placeId', 'displayName'],
  properties: {
    placeId: { type: 'string' },
    displayName: { type: 'string' },
    formattedAddress: { type: 'string' },
    googleMapsUri: { type: 'string', format: 'uri' },
    location: {
      type: 'object',
      required: ['latitude', 'longitude'],
      properties: {
        latitude: { type: 'number' },
        longitude: { type: 'number' },
      },
    },
    attributions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          provider: { type: 'string' },
          providerUri: { type: 'string' },
        },
      },
    },
  },
} satisfies ApiResponseSchemaHost['schema'];

@ApiTags('Places')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard, PlaceLookupThrottlerGuard)
@Roles('user')
@Controller('places')
export class PlacesController {
  constructor(
    @Inject(PLACE_DIRECTORY) private readonly directory: PlaceDirectoryPort,
  ) {}

  @Post('search')
  @HttpCode(200)
  @ApiBody({
    schema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 250 },
        pageSize: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
        pageToken: { type: 'string' },
      },
    },
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['places', 'nextPageToken'],
      properties: {
        places: { type: 'array', items: placeSchema },
        nextPageToken: { type: 'string', nullable: true },
      },
    },
  })
  search(@Body() body: SearchPlacesRequest) {
    return this.directory.search(body);
  }

  @Get(':placeId')
  @ApiOkResponse({
    schema: {
      ...placeSchema,
      properties: {
        ...placeSchema.properties,
        rating: { type: 'number' },
        userRatingCount: { type: 'integer' },
        regularOpeningHours: {
          type: 'object',
          properties: {
            weekdayDescriptions: { type: 'array', items: { type: 'string' } },
          },
        },
      },
    },
  })
  details(@Param('placeId') placeId: string) {
    if (!GOOGLE_PLACE_ID.test(placeId))
      throw new MeetupError('INVALID_INPUT', 'Invalid Google place ID');
    return this.directory.details(placeId);
  }
}
