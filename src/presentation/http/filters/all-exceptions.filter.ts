import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { DomainError } from '../../../shared-kernel/domain/domain-error';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();

    if (exception instanceof DomainError) {
      const statuses: Record<string, number> = {
        INVALID_CREDENTIALS: HttpStatus.UNAUTHORIZED,
        INVALID_TOKEN: HttpStatus.UNAUTHORIZED,
        ACCOUNT_LOCKED: HttpStatus.FORBIDDEN,
        ACCOUNT_NOT_FOUND: HttpStatus.NOT_FOUND,
        ADMIN_SELF_LOCK: HttpStatus.CONFLICT,
        ACTIVITY_TAG_NOT_FOUND: HttpStatus.NOT_FOUND,
        INVALID_INPUT: HttpStatus.BAD_REQUEST,
        MEETUP_TIME_POLL_NOT_FOUND: HttpStatus.NOT_FOUND,
        MEETUP_TIME_POLL_OPEN: HttpStatus.CONFLICT,
        MEETUP_TIME_POLL_CLOSED: HttpStatus.CONFLICT,
        MEETUP_TIME_POLL_DEADLINE_PASSED: HttpStatus.CONFLICT,
        MEETUP_SCHEDULE_REVISION_MISMATCH: HttpStatus.CONFLICT,
        MEETUP_COLLECTION_CYCLE_MISMATCH: HttpStatus.CONFLICT,
        MEETUP_TIME_POLL_FINALIZED: HttpStatus.CONFLICT,
        MEETUP_TIME_POLL_EXPIRED: HttpStatus.CONFLICT,
        MEETUP_TIME_OPTION_EXPIRED: HttpStatus.CONFLICT,
        MEETUP_TIME_DEADLINE_CONFLICT: HttpStatus.CONFLICT,
        PREFERENCE_COLLECTION_CLOSED_EARLY: HttpStatus.CONFLICT,
        PREFERENCE_CLOSE_EARLY_UNAVAILABLE: HttpStatus.CONFLICT,
        PREFERENCE_COLLECTION_CLOSED: HttpStatus.CONFLICT,
        PREFERENCE_DEADLINE_PASSED: HttpStatus.CONFLICT,
        PREFERENCE_COLLECTION_OPEN: HttpStatus.CONFLICT,
        MEETUP_SCHEDULE_REQUIRED: HttpStatus.CONFLICT,
        MEETUP_TIME_POLL_UNAVAILABLE: HttpStatus.CONFLICT,
        PREFERENCE_ROUND_MISMATCH: HttpStatus.CONFLICT,
        PREFERENCE_DRAFT_NOT_FOUND: HttpStatus.NOT_FOUND,
        PREFERENCE_DRAFT_CONFLICT: HttpStatus.CONFLICT,
        PREFERENCE_DRAFT_STALE: HttpStatus.CONFLICT,
        PREFERENCE_DRAFT_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
        PREFERENCE_DRAFT_RATE_LIMITED: HttpStatus.TOO_MANY_REQUESTS,
        INVALID_PREFERENCE_LEVEL: HttpStatus.BAD_REQUEST,
        SELF_FRIENDSHIP: HttpStatus.BAD_REQUEST,
        FRIEND_USER_NOT_FOUND: HttpStatus.NOT_FOUND,
        FRIENDSHIP_NOT_FOUND: HttpStatus.NOT_FOUND,
        FRIENDSHIP_RESPONSE_FORBIDDEN: HttpStatus.FORBIDDEN,
        FRIENDSHIP_NOT_PENDING: HttpStatus.CONFLICT,
        FRIENDSHIP_NOT_ACCEPTED: HttpStatus.CONFLICT,
        FRIENDSHIP_ALREADY_EXISTS: HttpStatus.CONFLICT,
        FRIENDSHIP_RETRY_NOT_ALLOWED: HttpStatus.CONFLICT,
        LOCATION_ACCESS_DENIED: HttpStatus.FORBIDDEN,
        INVALID_LOCATION_SAMPLE: HttpStatus.BAD_REQUEST,
        MEETUP_NOT_FOUND: HttpStatus.NOT_FOUND,
        MEETUP_FORBIDDEN: HttpStatus.FORBIDDEN,
        MEETUP_VOTING_CLOSED: HttpStatus.CONFLICT,
        MEETUP_VOTING_OPEN: HttpStatus.CONFLICT,
        CHAT_FORBIDDEN: HttpStatus.FORBIDDEN,
        DIRECT_CHAT_FORBIDDEN: HttpStatus.FORBIDDEN,
        MEETUP_INVITEE_UNAVAILABLE: HttpStatus.BAD_REQUEST,
        MEETUP_INVITE_LINK_NOT_FOUND: HttpStatus.NOT_FOUND,
        MEETUP_INVITE_LINK_FORBIDDEN: HttpStatus.FORBIDDEN,
        MEETUP_INVITE_LINK_INVALID_EXPIRY: HttpStatus.BAD_REQUEST,
        MEETUP_INVITE_RATE_LIMITED: HttpStatus.TOO_MANY_REQUESTS,
        MEETUP_CANCELLED: HttpStatus.CONFLICT,
        MEETUP_FINALIZED: HttpStatus.CONFLICT,
        MEETUP_INVITATION_EXPIRED: HttpStatus.CONFLICT,
        FRIEND_QR_NOT_FOUND: HttpStatus.NOT_FOUND,
        FRIEND_QR_RATE_LIMITED: HttpStatus.TOO_MANY_REQUESTS,
        MEETUP_INSUFFICIENT_PARTICIPANTS: HttpStatus.BAD_REQUEST,
        RECOMMENDATION_INSUFFICIENT_LOCATIONS: HttpStatus.BAD_REQUEST,
        MEETUP_PLACE_SELECTION_MODE_MISMATCH: HttpStatus.CONFLICT,
        PLACE_NOT_FOUND: HttpStatus.NOT_FOUND,
        PLACE_LOOKUP_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
        PLACE_SEARCH_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
        INVALID_RECOMMENDATION_REQUEST: HttpStatus.BAD_REQUEST,
        INVALID_RECOMMENDATION_CONTEXT: HttpStatus.UNPROCESSABLE_ENTITY,
        UNSUPPORTED_OPENING_FILTER_FOR_CATEGORY: HttpStatus.BAD_REQUEST,
        INSUFFICIENT_VALID_MEMBERS: HttpStatus.BAD_REQUEST,
        NO_ELIGIBLE_CANDIDATES: HttpStatus.UNPROCESSABLE_ENTITY,
        NO_ROUTABLE_CANDIDATES: HttpStatus.UNPROCESSABLE_ENTITY,
        ROUTE_MATRIX_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
        INVALID_ROUTE_MATRIX_INPUT: HttpStatus.BAD_REQUEST,
        INVALID_RECOMMENDATION_CONFIG: HttpStatus.INTERNAL_SERVER_ERROR,
        INVALID_RECOMMENDATION_NUMERIC: HttpStatus.UNPROCESSABLE_ENTITY,
        IDEMPOTENCY_KEY_REUSED: HttpStatus.CONFLICT,
        RECOMMENDATION_RUN_IN_PROGRESS: HttpStatus.CONFLICT,
        RECOMMENDATION_RUN_TIMEOUT: HttpStatus.SERVICE_UNAVAILABLE,
        RECOMMENDATION_RUN_NOT_RUNNING: HttpStatus.CONFLICT,
        RECOMMENDATION_RUN_NOT_FOUND: HttpStatus.NOT_FOUND,
        MOMENT_INPUT_INVALID: HttpStatus.BAD_REQUEST,
        MOMENT_CONFLICT: HttpStatus.CONFLICT,
        MOMENT_FORBIDDEN: HttpStatus.FORBIDDEN,
        MOMENT_NOT_FOUND: HttpStatus.NOT_FOUND,
        MOMENT_MEDIA_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
        RECOMMENDATION_CANDIDATE_NOT_FOUND: HttpStatus.NOT_FOUND,
        RECOMMENDATION_RUN_FORBIDDEN: HttpStatus.FORBIDDEN,
        RECOMMENDATION_STALE_CONTEXT: HttpStatus.CONFLICT,
        RECOMMENDATION_EVENT_ID_REUSED: HttpStatus.CONFLICT,
        RECOMMENDATION_NOT_SHOWN: HttpStatus.CONFLICT,
      };
      const status = statuses[exception.code] ?? HttpStatus.CONFLICT;
      response.status(status).json({
        statusCode: status,
        code: exception.code,
        message: exception.message,
        ...(exception.publicDetails && {
          details: exception.publicDetails,
        }),
        path: redactTokenPath(request.url),
      });
      return;
    }

    if (exception instanceof HttpException) {
      response.status(exception.getStatus()).json(exception.getResponse());
      return;
    }

    this.logger.error(
      `Unhandled error for ${request.method} ${redactTokenPath(request.url)}`,
      exception instanceof Error ? exception.stack : undefined,
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
      path: redactTokenPath(request.url),
    });
  }
}

function redactTokenPath(path: string): string {
  return path
    .replace(/(\/meetup-invites\/)[^/?]+/gi, '$1:redacted')
    .replace(/(\/friends\/qr-sessions\/)[^/?]+/gi, '$1:redacted');
}
