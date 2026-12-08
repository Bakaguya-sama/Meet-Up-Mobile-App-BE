import { createHash } from 'node:crypto';
import { RecommendationError } from '../../domain/recommendation.error';
import type { CreateRecommendationRunRequest } from '../dto/recommendation-run.dto';
import { LEGACY_CATEGORY_GROUPS } from './group-taxonomy';
import type { RecommendationConfig } from '../recommendation-config';

export interface ValidatedRecommendationRequest {
  requestId: string;
  meetupId: string;
  topK: number;
  requiredCategories: string[];
  categoryMode?: 'group_preferences';
  openingFilter: 'ANY' | 'OPEN_AT_REQUEST_TIME' | 'OPEN_AT_SCHEDULED_TIME';
  searchRadiusMeters: number;
  payloadHash: string;
  refresh?: boolean;
  expectedScheduleRevision?: number;
  expectedCollectionCycle?: number;
  expectedPreferenceRound?: number;
}

export function validateRecommendationRequest(
  input: CreateRecommendationRunRequest,
  meetupId: string,
  config: RecommendationConfig,
): ValidatedRecommendationRequest {
  if (!input.requestId) {
    throw new RecommendationError(
      'INVALID_RECOMMENDATION_REQUEST',
      'Idempotency-Key must be a UUID v4',
    );
  }
  if (
    !input.filters ||
    (input.categoryMode !== undefined &&
      input.categoryMode !== 'group_preferences')
  ) {
    throw new RecommendationError(
      'INVALID_RECOMMENDATION_REQUEST',
      'Invalid filters or category mode',
    );
  }
  const groupMode = input.categoryMode === 'group_preferences';
  if (
    groupMode
      ? input.filters.categories !== undefined
      : !input.filters.categories?.length
  ) {
    throw new RecommendationError(
      'INVALID_RECOMMENDATION_REQUEST',
      'Categories are required only in legacy mode',
    );
  }
  const requested = input.filters.categories ?? [];
  const categories = [
    ...new Set(requested.map((value) => value.toLowerCase())),
  ].sort();
  if (
    categories.length !== requested.length ||
    categories.length > config.maxRequiredCategories
  ) {
    throw new RecommendationError(
      'INVALID_RECOMMENDATION_REQUEST',
      'Categories must be unique and within the configured limit',
    );
  }
  for (const category of categories) {
    if (!Object.hasOwn(LEGACY_CATEGORY_GROUPS, category)) {
      throw new RecommendationError(
        'INVALID_RECOMMENDATION_REQUEST',
        `Category ${category} is not supported by the active provider mapping`,
      );
    }
  }
  if (
    input.topK > config.maxTopK ||
    input.filters.radiusMeters > config.maxSearchRadiusMeters
  ) {
    throw new RecommendationError(
      'INVALID_RECOMMENDATION_REQUEST',
      'Request exceeds the configured limit',
    );
  }
  if (
    input.refresh &&
    (input.expectedScheduleRevision === undefined ||
      input.expectedCollectionCycle === undefined ||
      input.expectedPreferenceRound === undefined)
  ) {
    throw new RecommendationError(
      'INVALID_RECOMMENDATION_REQUEST',
      'Refresh requires the current schedule revision, collection cycle and preference round',
    );
  }
  const scope = {
    refresh: input.refresh || undefined,
    expectedScheduleRevision: input.expectedScheduleRevision,
    expectedCollectionCycle: input.expectedCollectionCycle,
    expectedPreferenceRound: input.expectedPreferenceRound,
  };
  const canonical = {
    ...scope,
    topK: input.topK,
    ...(groupMode ? { categoryMode: 'group_preferences' } : { categories }),
    openingFilter: input.filters.openingFilter,
    radiusMeters: input.filters.radiusMeters,
  };
  return {
    ...scope,
    requestId: input.requestId.toLowerCase(),
    meetupId: meetupId.toLowerCase(),
    topK: input.topK,
    requiredCategories: categories,
    ...(groupMode ? { categoryMode: input.categoryMode } : {}),
    openingFilter: input.filters.openingFilter,
    searchRadiusMeters: input.filters.radiusMeters,
    payloadHash: createHash('sha256')
      .update(JSON.stringify(canonical))
      .digest('hex'),
  };
}
