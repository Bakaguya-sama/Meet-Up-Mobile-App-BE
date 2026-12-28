import {
  mergePlacePriceObservation,
  type PlacePriceObservation,
} from '../../domain/place-price-range';
import type { ProviderAccounting } from './provider-accounting';
import type { PlaceSearchPort } from '../ports/place-search.port';
import type { OpeningFilter } from '../ports/place-search.port';
import type {
  PlaceCategoryMapping,
  RecommendationConfig,
} from '../recommendation-config';
import type { RawCandidate } from './candidate-filter';

import {
  amenityProfileForCategory,
  mergePlaceAmenities,
  type PlaceAmenities,
} from '../../domain/place-amenities';

interface RetrievalState {
  mapping: PlaceCategoryMapping;
  nextPageToken?: string;
  page: number;
  exhausted: boolean;
  candidates: RawCandidate[];
}

export class CandidateGenerator {
  constructor(
    private readonly places: PlaceSearchPort,
    private readonly config: RecommendationConfig,
    private readonly trace?: (stage: string, evidence: object) => void,
  ) {}

  async generate(
    input: {
      jobs: PlaceCategoryMapping[];
      collectPriceRange?: boolean;
      collectAmenities?: boolean;
      collectGroupFit?: boolean;
      collectParking?: boolean;
      radiusSearch?: { pageBudget: number };
      openingFilter: OpeningFilter;
      center: { latitude: number; longitude: number };
      radiusMeters: number;
    },
    accounting?: ProviderAccounting,
  ): Promise<{
    candidates: RawCandidate[];
    priceRanges: Map<string, PlacePriceObservation>;
    pagesUsed: number;
    amenities?: Map<string, PlaceAmenities>;
  }> {
    const states: RetrievalState[] = input.jobs.map((mapping) => ({
      mapping,
      page: 0,
      exhausted: false,
      candidates: [],
    }));
    const candidates: RawCandidate[] = [];
    const unique = new Set<string>();
    const priceRanges = new Map<string, PlacePriceObservation>();
    const amenities =
      input.collectAmenities || input.collectGroupFit || input.collectParking
        ? new Map<string, PlaceAmenities>()
        : undefined;
    let calls = 0;
    const pageBudget = Math.min(
      input.radiusSearch?.pageBudget ?? this.config.providerCallBudget,
      this.config.providerCallBudget,
    );
    while (
      calls < pageBudget &&
      (calls < input.jobs.length ||
        unique.size < this.config.candidateTargetCount) &&
      states.some((state) => !state.exhausted)
    ) {
      for (const state of states) {
        if (
          state.exhausted ||
          calls >= pageBudget ||
          (unique.size >= this.config.candidateTargetCount && state.page > 0)
        ) {
          continue;
        }
        const profile = amenityProfileForCategory(
          state.mapping.internalCategory,
        );
        const amenityProfile =
          input.collectAmenities ||
          (profile === 'groups' && input.collectGroupFit) ||
          (profile === 'parking' && input.collectParking)
            ? profile
            : undefined;
        const query = {
          query: state.mapping.textQuery,
          includedType: state.mapping.includedType,
          latitude: input.center.latitude,
          longitude: input.center.longitude,
          radiusMeters: input.radiusMeters,
          ...(input.openingFilter === 'OPEN_AT_REQUEST_TIME'
            ? { openNow: true }
            : {}),
          ...(input.openingFilter === 'OPEN_AT_SCHEDULED_TIME'
            ? { includeScheduledOpeningFields: true }
            : {}),
          includePrimaryType: true,
          ...(amenityProfile && { amenityProfile }),
          ...(input.collectPriceRange ? { includePriceRange: true } : {}),
          ...(state.nextPageToken ? { pageToken: state.nextPageToken } : {}),
        };
        accounting?.recordLogical('places');
        const page = accounting
          ? await this.places.searchPage(query, accounting)
          : await this.places.searchPage(query);
        if (accounting)
          accounting.retrievedCandidates += page.candidates.length;
        calls += 1;
        state.page += 1;
        state.nextPageToken = page.nextPageToken;
        state.exhausted = !page.nextPageToken;
        const results = [...page.candidates].sort((left, right) =>
          left.providerPlaceId.localeCompare(right.providerPlaceId),
        );
        for (const candidate of results) {
          const item: RawCandidate = {
            provider: candidate.provider ?? 'google-places',
            providerPlaceId: candidate.providerPlaceId,
            name: candidate.name,
            latitude: candidate.latitude,
            longitude: candidate.longitude,
            providerTypes: [...candidate.categories],
            sourceBranch: state.mapping.includedType,
            primaryType: candidate.primaryType,
            sourceCategory: state.mapping.internalCategory,
            sourcePage: state.page,
            ...(input.radiusSearch && {
              sourceSearchRadiusMeters: input.radiusMeters,
            }),
            businessStatus: candidate.businessStatus,
            rating0To5: candidate.rating,
            userRatingCount: candidate.userRatingCount,
            currentOpen: candidate.openingHours?.openNow,
            currentOpeningHours: candidate.currentOpeningHours,
            regularOpeningHours: candidate.regularOpeningHours,
            timeZoneId: candidate.timeZoneId,
            utcOffsetMinutes: candidate.utcOffsetMinutes,
          };
          candidates.push(item);
          state.candidates.push(item);
          const key = `${item.provider}:${item.providerPlaceId}`;
          unique.add(key);
          if (amenities && candidate.amenities)
            amenities.set(
              key,
              mergePlaceAmenities(amenities.get(key), candidate.amenities),
            );
          if (candidate.priceRange !== undefined) {
            priceRanges.set(
              key,
              mergePlacePriceObservation(
                priceRanges.get(key),
                candidate.priceRange,
              ),
            );
          }
        }
      }
    }
    if (input.radiusSearch)
      return {
        candidates,
        priceRanges,
        pagesUsed: calls,
        ...(amenities && { amenities }),
      };
    const selected = new Set<string>();
    const length = Math.max(
      0,
      ...states.map((state) => state.candidates.length),
    );
    for (
      let index = 0;
      index < length && selected.size < this.config.candidateMaxCount;
      index++
    ) {
      for (const state of states) {
        const candidate = state.candidates[index];
        if (candidate && selected.size < this.config.candidateMaxCount)
          selected.add(`${candidate.provider}:${candidate.providerPlaceId}`);
      }
    }
    this.trace?.('retrieval-cap', {
      cap: this.config.candidateMaxCount,
      discarded: [...unique].filter((key) => !selected.has(key)),
    });
    return {
      candidates: candidates.filter((candidate) =>
        selected.has(`${candidate.provider}:${candidate.providerPlaceId}`),
      ),
      priceRanges,
      pagesUsed: calls,
      ...(amenities && { amenities }),
    };
  }
}
