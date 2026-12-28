import { RANKING_PENALTY_VERSION } from '../../domain/ranking-penalties';
import { rankWithPenalties } from '../services/rank-with-penalties';
import { performance } from 'node:perf_hooks';
import {
  ProviderAccounting,
  PROVIDER_BUDGET_VERSION,
  type ProviderBudgetPolicy,
} from '../services/provider-accounting';
import type { RecommendationPipelineMeasurement } from '../services/recommendation-observability.service';
import { MeetupPreferenceRounds } from '../../../meetups/application/public/meetup-preference-rounds';
import { RecommendationRoundService } from '../services/recommendation-round.service';
import { randomUUID } from 'node:crypto';
import { searchRadiusLevels } from '../../domain/group-search-center';
import {
  mergePlacePriceObservation,
  type PlacePriceObservation,
} from '../../domain/place-price-range';
import { RecommendationError } from '../../domain/recommendation.error';
import type {
  RecommendationCandidateSnapshot,
  RecommendationRun,
  RecommendationSearchRadius,
} from '../../domain/recommendation-run';
import type { CreateRecommendationRunRequest } from '../dto/recommendation-run.dto';
import type { RecommendationRunStore } from '../ports/recommendation-run-store.port';
import {
  ADAPTIVE_SEARCH_POLICY,
  RECOMMENDATION_CONFIG_DEV_V1,
  type RecommendationSearchPolicy,
  type RecommendationConfig,
} from '../recommendation-config';
import {
  filterCandidatesWithAudit,
  type RawCandidate,
} from '../services/candidate-filter';
import { CandidateGenerator } from '../services/candidate-generator';
import { RecommendationContextBuilder } from '../services/recommendation-context.builder';
import { validateRecommendationRequest } from '../services/recommendation-request-validator';
import {
  RouteMatrixService,
  type RouteMatrixOutcome,
} from '../services/route-matrix.service';
import { MemberUtilityService } from '../services/member-utility.service';
import { GroupRankerService } from '../services/group-ranker.service';
import {
  FeatureBuilder,
  GROUP_FEATURE_SCHEMA,
} from '../services/feature-builder';
import {
  SCHEDULED_OPENING_EVALUATOR_VERSION,
  ScheduledOpeningEvaluator,
} from '../services/scheduled-opening.evaluator';
import {
  PLACE_PRICE_RANGE_REQUEST_VERSION,
  PLACE_SEARCH_REQUEST_OPTIONS_VERSION,
} from '../ports/place-search.port';
import { forecastDisplayedPlaces } from '../services/displayed-place-weather';
import {
  PLACE_SUITABILITY_VERSION,
  measurePlaceSuitabilityShadow,
} from '../services/place-suitability-shadow';
import {
  mergePlaceAmenities,
  type PlaceAmenities,
} from '../../domain/place-amenities';
import { measureBudgetShadow, validBudgetVnd } from '../services/budget-shadow';
import { RecommendationRunFreshnessGuard } from '../public/recommendation-run-freshness.guard';
import type { RecommendationRunResult } from '../../domain/recommendation-run';
import { applyScheduledOpeningPolicy } from '../services/scheduled-opening-policy';
import { ExplanationBuilder } from '../services/explanation-builder';
import { presentForViewer } from '../services/recommendation-result.presenter';
import { ClosingSoonEvaluator } from '../services/closing-soon.evaluator';
import { applyClosingPenalty } from '../services/closing-soon-adjuster';
import {
  applyWeatherPolicy,
  WEATHER_POLICY_VERSION,
  type WeatherEligibleCandidate,
} from '../services/weather-policy';
import type { WeatherContextPort } from '../ports/weather-context.port';
import { MeetupMembershipReader } from '../../../meetups/application/public/meetup-membership-reader';
import type { MeetupVoteReader } from '../../../meetups/application/public/meetup-vote-reader';
import { RecommendationObservabilityService } from '../services/recommendation-observability.service';

import {
  CURRENT_TAXONOMY_VERSION,
  LEGACY_CATEGORY_GROUPS,
} from '../services/group-taxonomy';
import { planGroupCategories } from '../services/group-category-plan';
import {
  measureTravelShadow,
  TRAVEL_SHADOW_VERSION,
} from '../services/travel-limit-shadow';

export class CreateRecommendationRunUseCase {
  constructor(
    private readonly store: RecommendationRunStore,
    private readonly contexts: RecommendationContextBuilder,
    private readonly candidates: CandidateGenerator,
    private readonly config: RecommendationConfig = RECOMMENDATION_CONFIG_DEV_V1,
    private readonly now: () => Date = () => new Date(),
    private readonly routes?: RouteMatrixService,
    private readonly utilities?: MemberUtilityService,
    private readonly ranker?: GroupRankerService,
    private readonly featureBuilder: FeatureBuilder = new FeatureBuilder(),
    private readonly openingEvaluator: ScheduledOpeningEvaluator = new ScheduledOpeningEvaluator(),
    private readonly freshness?: RecommendationRunFreshnessGuard,
    private readonly explanations: ExplanationBuilder = new ExplanationBuilder(),
    private readonly routingPreference:
      'TRAFFIC_UNAWARE' | 'TRAFFIC_AWARE' = 'TRAFFIC_UNAWARE',
    private readonly weather?: WeatherContextPort,
    private readonly memberships?: MeetupMembershipReader,
    private readonly observability?: RecommendationObservabilityService,
    private readonly rounds?: MeetupPreferenceRounds,
    private readonly roundService?: RecommendationRoundService,
    private readonly providerPolicy?: ProviderBudgetPolicy,
    private readonly travelShadowEnabled = false,
    private readonly searchPolicy: RecommendationSearchPolicy = 'medoid-fixed',
    private readonly placeSuitabilityEnabled = false,
    private readonly votes?: MeetupVoteReader,
    // Test harness hook. Evidence can contain raw coordinates and preferences.
    private readonly trace?: (stage: string, evidence: object) => void,
  ) {}

  async execute(
    actorId: string,
    meetupId: string,
    input: CreateRecommendationRunRequest,
  ) {
    const request = validateRecommendationRequest(input, meetupId, this.config);
    const contextStarted = performance.now();
    const policy = this.providerPolicy;
    const policyVersion = policy
      ? [
          PROVIDER_BUDGET_VERSION,
          policy.placesAttempts,
          policy.routesAttempts,
          policy.routeElements,
          policy.concurrency,
          policy.deadlineMs,
        ].join('.')
      : null;
    const runId = randomUUID();
    const usesAverageCenter = this.searchPolicy !== 'medoid-fixed';
    const adaptiveSearch = this.searchPolicy === 'average-adaptive';
    const searchRadius: RecommendationSearchRadius | undefined =
      usesAverageCenter
        ? {
            searchPolicyVersion: adaptiveSearch
              ? ADAPTIVE_SEARCH_POLICY.version
              : 'average-fixed-v1',
            initialSearchRadiusMeters: request.searchRadiusMeters,
          }
        : undefined;
    const prepare = async (
      readContext: () => ReturnType<RecommendationContextBuilder['build']>,
      preferenceRound?: number,
      membershipKey?: string,
      scheduleRevision?: number,
      collectionCycle?: number,
    ) => {
      const context = await readContext();
      const groupPlan = planGroupCategories(
        context.roundPreferenceSnapshot ??
          context.members.map((member) => ({
            participantId: member.participantId,
            tags: member.preferences,
          })),
        this.config.maxRequiredCategories,
        this.config.providerCallBudget,
        request.categoryMode
          ? undefined
          : request.requiredCategories.map(
              (category) => LEGACY_CATEGORY_GROUPS[category],
            ),
      );
      const categories = groupPlan.groups;
      this.trace?.('planner', {
        context,
        groupPlan,
        searchPolicy: this.searchPolicy,
      });
      const createdAt = this.now();
      const requestedAt = new Date(context.requestedAt);
      const scheduledAt = new Date(context.scheduledAt);
      if (
        !Number.isFinite(requestedAt.getTime()) ||
        !Number.isFinite(scheduledAt.getTime())
      ) {
        throw new RecommendationError(
          'INVALID_RECOMMENDATION_CONTEXT',
          'Meetup temporal context is invalid',
        );
      }
      const run: RecommendationRun = {
        id: runId,
        preferenceRound,
        roundPreferenceSnapshot:
          membershipKey && context.roundPreferenceSnapshot
            ? {
                membershipKey,
                expectedAttendeeCount: context.acceptedMemberCount,
                ...(this.placeSuitabilityEnabled && {
                  placeSuitabilityVersion: PLACE_SUITABILITY_VERSION,
                }),
                ...(searchRadius && { searchRadius }),
                preferences: context.roundPreferenceSnapshot,
                ...(this.travelShadowEnabled && {
                  travelShadowVersion: TRAVEL_SHADOW_VERSION,
                }),
                retrievalPlan: {
                  groups: groupPlan.groups,
                  types: groupPlan.jobs.map((job) => job.includedType),
                  fallback: groupPlan.fallback,
                },
              }
            : undefined,
        meetupId: request.meetupId,
        requestId: request.requestId,
        payloadHash: request.payloadHash,
        requestedById: actorId.toLowerCase(),
        requestedK: request.topK,
        status: 'RUNNING',
        failureCode: null,
        rankingStrategy: 'fair-pareto-v1',
        algorithmVersion: RANKING_PENALTY_VERSION,
        configVersion: this.config.version,
        featureSchemaVersion: GROUP_FEATURE_SCHEMA,
        providerMappingVersion: CURRENT_TAXONOMY_VERSION,
        providerRequestOptionsVersion: [
          PLACE_SEARCH_REQUEST_OPTIONS_VERSION,
          policyVersion,
          context.members.some((member) => validBudgetVnd(member.budgetVnd))
            ? PLACE_PRICE_RANGE_REQUEST_VERSION
            : null,
        ]
          .filter(Boolean)
          .join('+'),
        preferenceFingerprint: context.preferenceFingerprint ?? null,
        openingFilter: request.openingFilter,
        openingEvaluatorVersion: SCHEDULED_OPENING_EVALUATOR_VERSION,
        routingPreferenceRequested: this.routingPreference,
        routingPreferenceEffective: this.routingPreference,
        weatherPolicyRequested: request.weatherPolicy,
        weatherPolicyEffective: request.weatherPolicy,
        weatherPolicyVersion: WEATHER_POLICY_VERSION,
        closingPolicyVersion: this.config.closingPolicy.version,
        requestedAt,
        scheduledAtSnapshot: scheduledAt,
        scheduleRevisionSnapshot: scheduleRevision,
        collectionCycleSnapshot: collectionCycle,
        createdAt,
        completedAt: null,
        effectiveK: null,
        warnings: [],
        randomSeed: null,
        routeBatchCount: null,
        routeElementCount: null,
      };
      const persisted = await this.store.create(run);
      return {
        kind: 'new' as const,
        persisted,
        context,
        scheduledAt,
        groupPlan,
        categories,
      };
    };
    let locations:
      | Awaited<ReturnType<RecommendationContextBuilder['prepareLocations']>>
      | undefined;
    const readContext = () =>
      this.contexts.build(
        actorId,
        request.meetupId,
        locations,
        usesAverageCenter ? 'average' : 'medoid',
      );
    const observedRound = await this.rounds?.locked(
      request.meetupId,
      async (round) => {
        round.assertOrganizer(actorId.toLowerCase());
        return {
          number: round.state.preferenceRound,
          membershipKey: round.membershipKey,
          scheduleRevision: round.state.scheduleRevision,
        };
      },
    );
    if (observedRound) await this.roundService?.recoverActive(request.meetupId);
    if (
      this.rounds &&
      !(await this.store.findByRequest(request.meetupId, request.requestId))
    ) {
      locations = await this.contexts.prepareLocations(
        actorId,
        request.meetupId,
      );
    }
    const reserve = async (
      start: () => ReturnType<typeof prepare>,
    ): Promise<
      | Awaited<ReturnType<typeof prepare>>
      | { kind: 'existing'; persisted: RecommendationRunResult }
    > => {
      const existing = await this.store.findByRequest(
        request.meetupId,
        request.requestId,
      );
      if (existing) return { kind: 'existing', persisted: existing };
      return start();
    };
    const reservation = this.rounds
      ? await this.rounds.locked(request.meetupId, (round) =>
          reserve(async () => {
            if (round.state.preferenceRound !== observedRound?.number) {
              throw new RecommendationError(
                'PREFERENCE_ROUND_MISMATCH',
                'Preference collection round changed; refresh the meetup',
              );
            }
            if (round.membershipKey !== observedRound.membershipKey) {
              throw new RecommendationError(
                'RECOMMENDATION_STALE_CONTEXT',
                'Membership changed while starting the run; retry',
              );
            }
            round.assertCollectionCycle(
              request.expectedCollectionCycle,
              request.expectedPreferenceRound,
              true,
            );
            round.assertScheduleRevision(
              request.expectedScheduleRevision ??
                (round.state.collectionCycle > 1
                  ? undefined
                  : observedRound.scheduleRevision),
            );
            if (request.refresh && round.state.activeRecommendationRunId) {
              const active = await this.store.findById(
                request.meetupId,
                round.state.activeRecommendationRunId,
              );
              if (active?.status === 'RUNNING') {
                throw new RecommendationError(
                  'RECOMMENDATION_RUN_IN_PROGRESS',
                  'Wait for the current run',
                );
              }
            }
            const number = round.start(
              actorId.toLowerCase(),
              runId,
              request.refresh,
            );
            return prepare(
              () => round.snapshot(readContext),
              number,
              round.membershipKey,
              round.state.scheduleRevision,
              round.state.collectionCycle,
            );
          }),
        )
      : await reserve(() => prepare(readContext));
    const run = reservation.persisted;
    if (run.id !== runId || reservation.kind === 'existing') {
      this.assertIdempotent(run, actorId, request.payloadHash);
      return this.present(run, actorId, request.meetupId);
    }
    const { context, scheduledAt, groupPlan, categories } = reservation;
    const { searchCenter } = context;
    const accounting =
      this.observability || this.providerPolicy || this.trace
        ? new ProviderAccounting(this.providerPolicy, undefined, (attempt) => {
            this.observability?.recordProviderAttempt(run.id, attempt);
            this.trace?.('provider-attempt', attempt);
          })
        : undefined;
    const measurement: RecommendationPipelineMeasurement = {
      outcome: 'failed',
      groupSize:
        (context.acceptedMemberCount ?? context.members.length) < 5
          ? '2_to_4'
          : (context.acceptedMemberCount ?? context.members.length) < 10
            ? '5_to_9'
            : '10_plus',
      algorithmVersion: run.algorithmVersion,
      configVersion: run.configVersion,
      providerMappingVersion: run.providerMappingVersion,
      featureSchemaVersion: run.featureSchemaVersion,
      policyInput: {
        categories: request.requiredCategories,
        openingFilter: request.openingFilter,
        requestedK: request.topK,
      },
      counts: {
        acceptedMembers: context.acceptedMemberCount ?? null,
        validMembers: context.members.length,
        raw: null,
        unique: null,
        eligible: null,
        routable: null,
        displayed: null,
        unknownOpening: null,
        missingRating: null,
        routeFailures: null,
      },
      dispersion: context.dispersion ?? null,
      fallbacks: [],
      stageLatencyMs: {
        context: Math.round(performance.now() - contextStarted),
      },
      exclusions: {},
      groupPlan: {
        fallback: groupPlan.fallback,
        jobs: groupPlan.jobs.length,
        omittedGroups: groupPlan.omittedGroups,
        omittedBranches: groupPlan.omittedBranches,
        plannedGroups: groupPlan.groups.length,
        coveredGroups: null,
        unknownTypeCandidates: null,
      },
    };
    if (searchRadius)
      measurement.searchRadius = {
        ...searchRadius,
        levelsEvaluated: 0,
        groupsOmittedForPageCap: 0,
      };
    let stage: keyof typeof measurement.stageLatencyMs = 'places';
    let stageStarted = performance.now();
    const endStage = () => {
      measurement.stageLatencyMs[stage] =
        (measurement.stageLatencyMs[stage] ?? 0) +
        Math.round(performance.now() - stageStarted);
    };
    const startStage = (next: typeof stage) => {
      endStage();
      stage = next;
      stageStarted = performance.now();
    };
    let completedRun: RecommendationRunResult;
    try {
      const budgets = new Map(
        context.members.map((member) => [
          member.participantId,
          member.budgetVnd,
        ]),
      );
      const raw: RawCandidate[] = [];
      const priceRanges = new Map<string, PlacePriceObservation>();
      const amenities = new Map<string, PlaceAmenities>();
      const forecasts = new Map<
        string,
        ReturnType<WeatherContextPort['forecast']>
      >();
      const forecast = this.weather?.forecast.bind(this.weather);
      const weather =
        adaptiveSearch && forecast
          ? {
              forecast: (
                input: Parameters<WeatherContextPort['forecast']>[0],
              ) => {
                const key = [input.latitude, input.longitude].join(',');
                const previous = forecasts.get(key);
                if (previous) return previous;
                const next = forecast(input);
                forecasts.set(key, next);
                return next;
              },
            }
          : this.weather;
      const filterCandidatesAtRadius = async (radiusMeters: number) => {
        measurement.counts.raw = raw.length;
        startStage('filter');
        const residualOutcome = filterCandidatesWithAudit(
          raw,
          searchCenter,
          radiusMeters,
          categories,
        );
        measurement.counts.unique =
          residualOutcome.eligible.length + residualOutcome.filtered.length;
        const openingPolicy =
          request.openingFilter === 'OPEN_AT_SCHEDULED_TIME'
            ? applyScheduledOpeningPolicy(
                residualOutcome.eligible,
                scheduledAt,
                this.openingEvaluator,
              )
            : {
                candidates: residualOutcome.eligible,
                filtered: [],
                warnings: [],
              };
        const closingEvaluator = new ClosingSoonEvaluator(
          this.config.closingPolicy,
        );
        const openingCandidates = adaptiveSearch
          ? openingPolicy.candidates.slice(0, this.config.candidateMaxCount)
          : openingPolicy.candidates;
        const closingCandidates = openingCandidates.map((candidate) => ({
          ...candidate,
          closingEvidence: closingEvaluator.evaluate(candidate, scheduledAt),
        }));
        const weatherPolicy = await applyWeatherPolicy(
          closingCandidates,
          scheduledAt,
          run.weatherPolicyRequested === 'FILTER_OUTDOOR'
            ? 'FILTER_OUTDOOR'
            : 'OFF',
          weather,
        );
        const eligible = weatherPolicy.candidates;
        this.trace?.('filter', {
          radiusMeters,
          rawCount: raw.length,
          invalidOccurrences: raw.filter(
            (candidate) =>
              !candidate.providerPlaceId ||
              !Number.isFinite(candidate.latitude) ||
              !Number.isFinite(candidate.longitude),
          ),
          residualOutcome,
          openingPolicy,
          closingCandidates,
          discardedByCap: openingPolicy.candidates
            .slice(openingCandidates.length)
            .map(({ canonicalCandidateKey }) => canonicalCandidateKey),
          weatherPolicy,
          eligible,
        });
        if (
          run.weatherPolicyRequested === 'FILTER_OUTDOOR' &&
          weatherPolicy.effectivePolicy !== 'FILTER_OUTDOOR'
        ) {
          if (!measurement.fallbacks.includes('weather'))
            measurement.fallbacks.push('weather');
        }
        measurement.exclusions = {};
        for (const { reason } of [
          ...residualOutcome.filtered,
          ...openingPolicy.filtered,
          ...weatherPolicy.filtered,
        ]) {
          measurement.exclusions[reason] =
            (measurement.exclusions[reason] ?? 0) + 1;
        }
        measurement.counts.eligible = eligible.length;
        if (measurement.groupPlan) {
          measurement.groupPlan.coveredGroups = new Set(
            eligible.flatMap(
              (candidate) => candidate.matchedRequiredCategories,
            ),
          ).size;
          measurement.groupPlan.unknownTypeCandidates =
            residualOutcome.filtered.filter(
              ({ candidate }) => !candidate.normalizedTags.length,
            ).length;
        }
        measurement.counts.unknownOpening =
          request.openingFilter === 'OPEN_AT_SCHEDULED_TIME'
            ? eligible.filter(
                (candidate) => candidate.scheduledOpeningStatus === 'UNKNOWN',
              ).length
            : null;
        measurement.counts.missingRating = eligible.filter(
          (candidate) => candidate.rating0To5 == null,
        ).length;
        return { eligible, residualOutcome, openingPolicy, weatherPolicy };
      };
      const origins = context.members.map((member) => ({
        participantId: member.participantId,
        latitude: member.latitude,
        longitude: member.longitude,
        travelMode: member.travelMode,
      }));
      const routesForSearch = adaptiveSearch
        ? this.routes?.forRadiusSearch(origins, request.topK, accounting)
        : undefined;
      let sawEligibleCandidate = false;
      const findRoutesForEligibleCandidates = async (
        eligible: WeatherEligibleCandidate[],
      ) => {
        measurement.counts.routable = 0;
        if (!eligible.length) return undefined;
        sawEligibleCandidate = true;
        if (!this.routes || !this.utilities || !this.ranker) {
          throw new RecommendationError(
            'INVALID_RECOMMENDATION_CONFIG',
            'Recommendation ranking services are not configured',
          );
        }
        startStage('routes');
        const destinations = eligible.map((candidate) => ({
          canonicalCandidateKey: candidate.canonicalCandidateKey,
          latitude: candidate.latitude,
          longitude: candidate.longitude,
        }));
        const outcome = routesForSearch
          ? await routesForSearch(destinations)
          : await this.routes.calculate(
              origins,
              destinations,
              request.topK,
              accounting,
            );
        this.trace?.('routes-outcome', { destinations, outcome });
        measurement.counts.routable = outcome.candidates.length;
        measurement.counts.routeFailures = outcome.failures.length;
        if (eligible.length > outcome.candidates.length)
          measurement.exclusions.NO_ROUTE =
            eligible.length - outcome.candidates.length;
        if (
          outcome.effectiveRoutingPreference !==
            outcome.requestedRoutingPreference &&
          !measurement.fallbacks.includes('traffic')
        )
          measurement.fallbacks.push('traffic');
        return outcome.candidates.length ? outcome : undefined;
      };

      const radii = adaptiveSearch
        ? searchRadiusLevels(
            request.searchRadiusMeters,
            this.config.maxSearchRadiusMeters,
            ADAPTIVE_SEARCH_POLICY.radiusExpansionStepMeters,
            ADAPTIVE_SEARCH_POLICY.maxRadiusExpansions,
          )
        : [request.searchRadiusMeters];
      const collectPriceRange = [...budgets.values()].some(validBudgetVnd);
      let pagesRemaining = this.config.providerCallBudget;
      let selected:
        Awaited<ReturnType<typeof filterCandidatesAtRadius>> | undefined;
      let routeOutcome: RouteMatrixOutcome | undefined;
      let effectiveSearchRadiusMeters: number | undefined;
      for (const [index, radiusMeters] of radii.entries()) {
        this.trace?.('radius', { index, radiusMeters, searchCenter });
        if (measurement.searchRadius)
          measurement.searchRadius.levelsEvaluated++;
        if (index > 0) {
          // Results returned outside an earlier Places bias can become eligible here.
          selected = await filterCandidatesAtRadius(radiusMeters);
          routeOutcome = await findRoutesForEligibleCandidates(
            selected.eligible,
          );
        }
        if (!routeOutcome && pagesRemaining > 0) {
          startStage('places');
          const hasLaterRadius = index < radii.length - 1;
          const initialRootQueries =
            adaptiveSearch && index === 0 && hasLaterRadius;
          const jobs = initialRootQueries
            ? groupPlan.jobs.slice(0, categories.length)
            : groupPlan.jobs;
          const pageBudget = initialRootQueries
            ? categories.length
            : hasLaterRadius && pagesRemaining > categories.length
              ? pagesRemaining - 1
              : pagesRemaining;
          if (measurement.searchRadius && adaptiveSearch)
            measurement.searchRadius.groupsOmittedForPageCap += Math.max(
              0,
              categories.length - pageBudget,
            );
          const page = await this.candidates.generate(
            {
              openingFilter: request.openingFilter,
              center: searchCenter,
              radiusMeters,
              jobs,
              collectPriceRange,
              collectGroupFit:
                (context.acceptedMemberCount ?? context.members.length) >= 2,
              collectParking: context.members.some(
                (member) => member.travelMode === 'DRIVE',
              ),
              ...(adaptiveSearch && { radiusSearch: { pageBudget } }),
            },
            accounting,
          );
          pagesRemaining -= adaptiveSearch ? page.pagesUsed : pagesRemaining;
          raw.push(...page.candidates);
          for (const [key, observation] of page.priceRanges)
            priceRanges.set(
              key,
              mergePlacePriceObservation(priceRanges.get(key), observation),
            );
          if (page.amenities)
            for (const [key, evidence] of page.amenities)
              amenities.set(
                key,
                mergePlaceAmenities(amenities.get(key), evidence),
              );
          selected = await filterCandidatesAtRadius(radiusMeters);
          routeOutcome = await findRoutesForEligibleCandidates(
            selected.eligible,
          );
        } else if (!routeOutcome && measurement.searchRadius) {
          measurement.searchRadius.groupsOmittedForPageCap += categories.length;
        }
        if (routeOutcome) {
          effectiveSearchRadiusMeters = radiusMeters;
          if (measurement.searchRadius) {
            measurement.searchRadius.effectiveSearchRadiusMeters = radiusMeters;
            measurement.searchRadius.radiusExpansionCount = index;
          }
          break;
        }
      }
      if (!selected || !routeOutcome) {
        throw new RecommendationError(
          sawEligibleCandidate
            ? 'NO_ROUTABLE_CANDIDATES'
            : 'NO_ELIGIBLE_CANDIDATES',
          sawEligibleCandidate
            ? 'No candidate has a valid route for every member'
            : 'No candidate satisfies the required constraints',
        );
      }
      const { eligible, residualOutcome, openingPolicy, weatherPolicy } =
        selected;
      startStage('ranking');
      const eligibleByKey = new Map(
        eligible.map((candidate) => [
          candidate.canonicalCandidateKey,
          candidate,
        ]),
      );
      const baseFeatures = this.featureBuilder
        .build(
          context.members.map((member) => ({
            participantId: member.participantId,
            preferences: member.preferences.map((value) => ({
              tagCode: value.tagCode,
              level: value.level,
            })),
          })),
          eligible,
          routeOutcome.candidates,
        )
        .map((feature) => this.utilities!.score(feature));
      const closingFeatures = applyClosingPenalty(
        baseFeatures,
        new Map(
          eligible.flatMap((candidate) =>
            candidate.closingEvidence
              ? [
                  [
                    candidate.canonicalCandidateKey,
                    candidate.closingEvidence,
                  ] as const,
                ]
              : [],
          ),
        ),
      );
      const seed = request.rankingSeed;
      const { features, ranking, baseline } = rankWithPenalties({
        features: closingFeatures,
        candidates: eligible,
        members: context.members,
        budgets,
        prices: priceRanges,
        amenities,
        expectedAttendeeCount:
          context.acceptedMemberCount ?? context.members.length,
        scheduledAt,
        evaluatedAt: this.now(),
        ranker: this.ranker!,
        strategy: run.rankingStrategy,
        topK: routeOutcome.effectiveK,
        seed,
      });
      this.trace?.('ranking', {
        features: closingFeatures,
        ranking: baseline,
        finalFeatures: features,
        finalRanking: ranking,
        seed,
        effectiveK: routeOutcome.effectiveK,
        routingPreference: routeOutcome.effectiveRoutingPreference,
      });
      const budgetShadowStarted = performance.now();
      measurement.budgetShadow = measureBudgetShadow({
        features: closingFeatures,
        budgets,
        candidates: eligible,
        priceRanges,
        ranker: this.ranker!,
        strategy: run.rankingStrategy,
        topK: routeOutcome.effectiveK,
        seed,
        baseline,
      });
      measurement.stageLatencyMs.budgetShadow = Math.round(
        performance.now() - budgetShadowStarted,
      );
      if (this.travelShadowEnabled) {
        measurement.travelShadow = measureTravelShadow({
          features: closingFeatures,
          ranker: this.ranker!,
          strategy: run.rankingStrategy,
          topK: routeOutcome.effectiveK,
          seed,
          baseline,
          limits: new Map(
            context.members.map((member) => [
              member.participantId,
              member.maxTravelSeconds,
            ]),
          ),
          closing: new Map(
            eligible.map((candidate) => [
              candidate.canonicalCandidateKey,
              candidate.closingEvidence?.closingPenalty ?? 0,
            ]),
          ),
        });
      }
      if (this.placeSuitabilityEnabled) {
        measurement.placeSuitabilityShadow = measurePlaceSuitabilityShadow({
          candidates: eligible,
          amenities,
          scheduledAt,
          expectedAttendeeCount: context.acceptedMemberCount,
          features: closingFeatures,
          strategy: run.rankingStrategy,
          effectiveK: routeOutcome.effectiveK,
          seed,
          baseline,
          ranker: this.ranker!,
        });
      }
      const displayedWeather =
        run.weatherPolicyRequested === 'WARN_ONLY'
          ? await forecastDisplayedPlaces(
              ranking
                .slice(0, routeOutcome.effectiveK)
                .map((item) => eligibleByKey.get(item.canonicalCandidateKey)!),
              scheduledAt,
              this.weather,
              Math.min(1500, Math.max(0, accounting?.remaining() ?? Infinity)),
            )
          : undefined;
      if (displayedWeather) measurement.weather = displayedWeather.measurement;
      this.trace?.('shadow', {
        budget: measurement.budgetShadow,
        travel: measurement.travelShadow,
        suitability: measurement.placeSuitabilityShadow,
      });
      const rankByKey = new Map(
        ranking.map((value) => [value.canonicalCandidateKey, value]),
      );
      const completedAt = this.now();
      const completionWarnings = [
        ...new Set([
          ...routeOutcome.warnings,
          ...openingPolicy.warnings,
          ...weatherPolicy.warnings,
          ...(displayedWeather &&
          displayedWeather.measurement.available <
            displayedWeather.measurement.locations
            ? ['WEATHER_DATA_UNAVAILABLE']
            : []),
          ...eligible
            .filter(
              (candidate) =>
                candidate.closingEvidence?.status === 'CLOSING_SOON',
            )
            .map(() => 'CLOSING_SOON'),
        ]),
      ];
      const candidatesByKey = new Map<string, string>();
      const candidateSnapshots: RecommendationCandidateSnapshot[] =
        routeOutcome.candidates.map((routable) => {
          const candidate = eligibleByKey.get(routable.canonicalCandidateKey)!;
          const ranked = rankByKey.get(routable.canonicalCandidateKey)!;
          const id = randomUUID();
          candidatesByKey.set(candidate.canonicalCandidateKey, id);
          return {
            id,
            runId: run.id,
            canonicalCandidateKey: candidate.canonicalCandidateKey,
            provider: candidate.provider,
            providerPlaceId: candidate.providerPlaceId,
            name: candidate.name,
            latitude: candidate.latitude,
            longitude: candidate.longitude,
            providerTypes: [...candidate.providerTypes],
            sourceCategories: [...candidate.sourceCategories],
            sourcePages: [...candidate.sourcePages],
            taxonomyEvidence: candidate.taxonomyEvidence,
            filterStatus: 'ELIGIBLE' as const,
            filterReason: null,
            createdAt: completedAt,
            normalizedTags: [...candidate.normalizedTags],
            rating0To5: candidate.rating0To5 ?? null,
            userRatingCount: candidate.userRatingCount ?? null,
            finalRank: ranked.finalRank,
            groupUtility: ranked.groupUtility,
            candidateLeastMiseryUtility: ranked.leastMiseryUtility,
            paretoLevel: ranked.paretoLevel,
            inclusionProbability: ranked.inclusionProbability,
            avgEtaSeconds: ranked.avgEtaSeconds,
            maxEtaSeconds: ranked.maxEtaSeconds,
            etaRangeSeconds: ranked.etaRangeSeconds,
            scheduledOpeningStatus: candidate.scheduledOpeningStatus ?? null,
            openingEvidence: candidate.openingEvidence
              ? structuredClone(candidate.openingEvidence)
              : null,
            weatherEvidence:
              displayedWeather?.forecasts.get(
                candidate.canonicalCandidateKey,
              ) ??
              (candidate.weatherEvidence
                ? structuredClone(candidate.weatherEvidence)
                : null),
            closingEvidence: candidate.closingEvidence
              ? structuredClone(candidate.closingEvidence)
              : null,
          };
        });
      const routableKeys = new Set(
        routeOutcome.candidates.map(
          (candidate) => candidate.canonicalCandidateKey,
        ),
      );
      const filteredCandidates = [
        ...residualOutcome.filtered,
        ...openingPolicy.filtered,
        ...weatherPolicy.filtered,
        ...eligible
          .filter(
            (candidate) => !routableKeys.has(candidate.canonicalCandidateKey),
          )
          .map((candidate) => ({ candidate, reason: 'NO_ROUTE' as const })),
      ];
      for (const audit of filteredCandidates) {
        const id = randomUUID();
        candidatesByKey.set(audit.candidate.canonicalCandidateKey, id);
        candidateSnapshots.push(
          filteredSnapshot(
            run.id,
            id,
            audit.candidate,
            audit.reason,
            completedAt,
          ),
        );
      }
      const places = ranking.map((ranked) => {
        const candidate = eligibleByKey.get(ranked.canonicalCandidateKey)!;
        const candidateId = candidatesByKey.get(ranked.canonicalCandidateKey)!;
        return {
          id: randomUUID(),
          runId: run.id,
          candidateId,
          canonicalCandidateKey: ranked.canonicalCandidateKey,
          rank: ranked.finalRank,
          groupUtility: ranked.groupUtility,
          candidateLeastMiseryUtility: ranked.leastMiseryUtility,
          paretoLevel: ranked.paretoLevel,
          inclusionProbability: ranked.inclusionProbability,
          avgEtaSeconds: ranked.avgEtaSeconds,
          maxEtaSeconds: ranked.maxEtaSeconds,
          etaRangeSeconds: ranked.etaRangeSeconds,
          scheduledOpeningStatus: candidate.scheduledOpeningStatus ?? null,
          openingEvidence: candidate.openingEvidence
            ? structuredClone(candidate.openingEvidence)
            : null,
          weatherEvidence:
            displayedWeather?.forecasts.get(candidate.canonicalCandidateKey) ??
            (candidate.weatherEvidence
              ? structuredClone(candidate.weatherEvidence)
              : null),
          closingEvidence: candidate.closingEvidence
            ? structuredClone(candidate.closingEvidence)
            : null,
          explanation: this.explanations.build(
            run.rankingStrategy,
            {
              rank: ranked.finalRank,
              groupUtility: ranked.groupUtility,
              candidateLeastMiseryUtility: ranked.leastMiseryUtility,
              paretoLevel: ranked.paretoLevel,
              inclusionProbability: ranked.inclusionProbability,
              avgEtaSeconds: ranked.avgEtaSeconds,
              maxEtaSeconds: ranked.maxEtaSeconds,
              scheduledOpeningStatus: candidate.scheduledOpeningStatus ?? null,
              closingEvidence: candidate.closingEvidence
                ? structuredClone(candidate.closingEvidence)
                : null,
            },
            routeOutcome.effectiveK,
            completionWarnings,
          ),
          createdAt: completedAt,
        };
      });
      const completion = {
        ...(searchRadius && {
          searchRadius: {
            ...searchRadius,
            effectiveSearchRadiusMeters,
            radiusExpansionCount: radii.indexOf(effectiveSearchRadiusMeters!),
          },
        }),
        candidates: candidateSnapshots,
        memberFeatures: features.map((feature) => ({
          id: randomUUID(),
          runId: run.id,
          candidateId: candidatesByKey.get(feature.canonicalCandidateKey)!,
          participantId: feature.participantId,
          canonicalCandidateKey: feature.canonicalCandidateKey,
          etaSeconds: feature.etaSeconds,
          distanceMeters: feature.distanceMeters,
          staticDurationSeconds: feature.staticDurationSeconds ?? null,
          matchedTags: feature.matchedTags,
          missingFlags: feature.missingFlags,
          travelUtility: feature.travelUtility,
          preferenceUtility: feature.preferenceUtility,
          placeQualityUtility: feature.placeQualityUtility,
          memberUtility: feature.memberUtility,
          rankingUtility: feature.rankingUtility,
          routeStatus: 'OK' as const,
          createdAt: completedAt,
        })),
        places,
        effectiveK: routeOutcome.effectiveK,
        warnings: completionWarnings,
        randomSeed: seed,
        routeBatchCount: routeOutcome.batchCount,
        routeElementCount: routeOutcome.elementCount,
        routingPreferenceEffective: routeOutcome.effectiveRoutingPreference,
        weatherPolicyEffective:
          displayedWeather && this.weather
            ? ('WARN_ONLY' as const)
            : weatherPolicy.effectivePolicy,
        readyEventId: randomUUID(),
      };
      startStage('persist');
      const completed = this.roundService
        ? await this.roundService.complete(run, completion, completedAt)
        : await this.store.complete(run.id, completion, completedAt);
      if (!completed)
        throw new RecommendationError(
          'RECOMMENDATION_RUN_TIMEOUT',
          'Recommendation run expired',
        );

      completedRun = completed;
      measurement.outcome = 'completed';
      measurement.counts.displayed = completed.places.filter(
        (place) => place.rank <= (completed.effectiveK ?? 0),
      ).length;
      this.observability?.recordCompleted(completed);
    } catch (error) {
      const code =
        error instanceof RecommendationError
          ? error.code
          : 'PLACE_SEARCH_UNAVAILABLE';
      if (this.roundService)
        await this.roundService.fail(run, code, this.now());
      else await this.store.fail(run.id, code, this.now());
      measurement.failureCode = code;
      if (code === 'NO_ROUTABLE_CANDIDATES') {
        measurement.counts.routable = 0;
        measurement.exclusions.NO_ROUTE = measurement.counts.eligible ?? 0;
      }
      this.observability?.recordFailure(code);
      if (error instanceof RecommendationError) throw error;
      throw new RecommendationError(
        'PLACE_SEARCH_UNAVAILABLE',
        'Place search failed',
      );
    } finally {
      endStage();
      if (accounting) {
        this.observability?.recordPipeline(measurement, accounting);
        this.trace?.('provider-accounting', accounting.snapshot());
      }
    }
    return this.present(completedRun, actorId, request.meetupId);
  }

  private async present(
    run: RecommendationRunResult,
    actorId: string,
    meetupId: string,
  ) {
    const participantId = this.memberships
      ? await this.memberships.findAcceptedParticipantId(meetupId, actorId)
      : run.requestedById;
    if (!participantId) {
      throw new RecommendationError(
        'RECOMMENDATION_RUN_FORBIDDEN',
        'Recommendation run is unavailable to this actor',
      );
    }
    const status = this.freshness
      ? await this.freshness.status(run)
      : 'CURRENT_CONTEXT';
    const voteSummary = this.votes
      ? await this.votes.getRunVoteSummary(run.meetupId, run.id, participantId)
      : undefined;
    return presentForViewer(participantId, run, status, voteSummary);
  }

  private assertIdempotent(
    existing: RecommendationRun,
    actorId: string,
    payloadHash: string,
  ) {
    if (existing.requestedById !== actorId.toLowerCase()) {
      throw new RecommendationError(
        'RECOMMENDATION_RUN_FORBIDDEN',
        'Recommendation run is unavailable to this actor',
      );
    }
    if (existing.payloadHash !== payloadHash) {
      throw new RecommendationError(
        'IDEMPOTENCY_KEY_REUSED',
        'Idempotency key was used with a different payload',
      );
    }
    if (!this.rounds && existing.status === 'RUNNING') {
      throw new RecommendationError(
        'RECOMMENDATION_RUN_IN_PROGRESS',
        'Recommendation run is in progress',
      );
    }
    if (!this.rounds && existing.status === 'FAILED') {
      throw new RecommendationError(
        existing.failureCode ?? 'RECOMMENDATION_RUN_FAILED',
        'The previous recommendation run failed',
      );
    }
  }
}

function filteredSnapshot(
  runId: string,
  id: string,
  candidate: WeatherEligibleCandidate,
  reason: string,
  createdAt: Date,
) {
  return {
    id,
    runId,
    canonicalCandidateKey: candidate.canonicalCandidateKey,
    provider: candidate.provider,
    providerPlaceId: candidate.providerPlaceId,
    name: candidate.name,
    latitude: candidate.latitude,
    longitude: candidate.longitude,
    providerTypes: [...candidate.providerTypes],
    sourceCategories: [...candidate.sourceCategories],
    sourcePages: [...candidate.sourcePages],
    taxonomyEvidence: candidate.taxonomyEvidence,
    filterStatus: 'FILTERED' as const,
    filterReason: reason,
    createdAt,
    normalizedTags: [...candidate.normalizedTags],
    rating0To5: candidate.rating0To5 ?? null,
    userRatingCount: candidate.userRatingCount ?? null,
    finalRank: null,
    groupUtility: null,
    candidateLeastMiseryUtility: null,
    paretoLevel: null,
    inclusionProbability: null,
    avgEtaSeconds: null,
    maxEtaSeconds: null,
    etaRangeSeconds: null,
    scheduledOpeningStatus: candidate.scheduledOpeningStatus ?? null,
    openingEvidence: candidate.openingEvidence
      ? structuredClone(candidate.openingEvidence)
      : null,
    weatherEvidence: candidate.weatherEvidence
      ? structuredClone(candidate.weatherEvidence)
      : null,
    closingEvidence: candidate.closingEvidence
      ? structuredClone(candidate.closingEvidence)
      : null,
  };
}
