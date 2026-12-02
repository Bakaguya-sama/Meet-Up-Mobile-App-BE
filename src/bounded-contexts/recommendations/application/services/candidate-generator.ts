import type { ProviderAccounting } from './provider-accounting';
import type { PlaceSearchPort } from '../ports/place-search.port';
import type { OpeningFilter } from '../ports/place-search.port';
import type {
  PlaceCategoryMapping,
  RecommendationConfig,
} from '../recommendation-config';
import type { RawCandidate } from './candidate-filter';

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
  ) {}

  async generate(
    input: {
      categories: string[];
      jobs?: PlaceCategoryMapping[];
      openingFilter: OpeningFilter;
      center: { latitude: number; longitude: number };
      radiusMeters: number;
    },
    accounting?: ProviderAccounting,
  ): Promise<RawCandidate[]> {
    const mappings = new Map(
      this.config.categoryMappings.map((mapping) => [
        mapping.internalCategory,
        mapping,
      ]),
    );
    const states: RetrievalState[] = (
      input.jobs ??
      [...input.categories].sort().map((category) => mappings.get(category)!)
    ).map((mapping) => ({
      mapping,
      page: 0,
      exhausted: false,
      candidates: [],
    }));
    const candidates: RawCandidate[] = [];
    const unique = new Set<string>();
    const count = () => (input.jobs ? unique.size : candidates.length);
    let calls = 0;
    while (
      calls < this.config.providerCallBudget &&
      (calls < (input.jobs?.length ?? 0) ||
        count() < this.config.candidateTargetCount) &&
      states.some((state) => !state.exhausted)
    ) {
      for (const state of states) {
        if (
          state.exhausted ||
          calls >= this.config.providerCallBudget ||
          (count() >= this.config.candidateTargetCount &&
            (!input.jobs || state.page > 0))
        ) {
          continue;
        }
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
          ...(input.jobs ? { includePrimaryType: true } : {}),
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
        const results = input.jobs
          ? [...page.candidates].sort((left, right) =>
              left.providerPlaceId.localeCompare(right.providerPlaceId),
            )
          : page.candidates;
        for (const candidate of results) {
          if (!input.jobs && candidates.length >= this.config.candidateMaxCount)
            break;
          const item: RawCandidate = {
            provider: candidate.provider ?? 'google-places',
            providerPlaceId: candidate.providerPlaceId,
            name: candidate.name,
            latitude: candidate.latitude,
            longitude: candidate.longitude,
            providerTypes: [...candidate.categories],
            ...(input.jobs
              ? {
                  sourceBranch: state.mapping.includedType,
                  primaryType: candidate.primaryType,
                }
              : {}),
            sourceCategory: state.mapping.internalCategory,
            sourcePage: state.page,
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
          if (input.jobs) {
            state.candidates.push(item);
            unique.add(`${item.provider}:${item.providerPlaceId}`);
          }
        }
      }
    }
    if (!input.jobs) return candidates.slice(0, this.config.candidateMaxCount);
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
    return candidates.filter((candidate) =>
      selected.has(`${candidate.provider}:${candidate.providerPlaceId}`),
    );
  }
}
