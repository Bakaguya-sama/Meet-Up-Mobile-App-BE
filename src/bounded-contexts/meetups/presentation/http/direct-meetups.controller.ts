import {
  Body,
  Controller,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../../presentation/http/decorators/current-user.decorator';
import { Roles } from '../../../../presentation/http/decorators/roles.decorator';
import { AccessTokenGuard } from '../../../../presentation/http/guards/access-token.guard';
import { RolesGuard } from '../../../../presentation/http/guards/roles.guard';
import { ChangeMeetupSelectedPlaceUseCase } from '../../application/use-cases/change-meetup-selected-place.use-case';
import { FinalizeDirectMeetupUseCase } from '../../application/use-cases/finalize-direct-meetup.use-case';
import { SelectedPlaceRequest } from '../../application/dto/meetup-request.dto';
import {
  directSelectedPlaceSchema,
  meetupDetailSchema,
} from './meetups.openapi';

@ApiTags('Meetups')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('user')
@Controller('meetups')
export class DirectMeetupsController {
  constructor(
    private readonly changeSelectedPlace: ChangeMeetupSelectedPlaceUseCase,
    private readonly finalizeDirectMeetup: FinalizeDirectMeetupUseCase,
  ) {}

  @Patch(':meetupId/selected-place')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Replace the selected place of an open direct meetup',
  })
  @ApiBody({ schema: directSelectedPlaceSchema })
  @ApiOkResponse({ schema: meetupDetailSchema })
  @ApiConflictResponse({
    description: 'MEETUP_PLACE_SELECTION_MODE_MISMATCH or MEETUP_NOT_EDITABLE',
  })
  changePlace(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', ParseUUIDPipe) meetupId: string,
    @Body() body: SelectedPlaceRequest,
  ) {
    return this.changeSelectedPlace.execute(actorId, meetupId, body);
  }

  @Post(':meetupId/finalize')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Finalize a direct meetup with an official meeting time',
  })
  @ApiOkResponse({ schema: meetupDetailSchema })
  @ApiConflictResponse({
    description:
      'MEETUP_PLACE_SELECTION_MODE_MISMATCH, MEETUP_NOT_EDITABLE or MEETUP_SCHEDULE_REQUIRED',
  })
  finalizeDirect(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', ParseUUIDPipe) meetupId: string,
  ) {
    return this.finalizeDirectMeetup.execute(actorId, meetupId);
  }
}
