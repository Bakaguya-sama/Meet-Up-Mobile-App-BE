import type {
  RecommendationPublicView,
  RecommendationRunResult,
} from '../../domain/recommendation-run';
import type { RecommendationContextStatus } from '../../domain/temporal-context';
import type { RunVoteSummary } from '../../../meetups/application/public/meetup-vote-reader';

export function presentForViewer(
  actorId: string,
  run: RecommendationRunResult,
  contextStatus: RecommendationContextStatus,
  voteSummary?: RunVoteSummary,
): RecommendationPublicView {
  const candidateById = new Map(
    run.candidates.map((candidate) => [candidate.id, candidate]),
  );
  const featuresByCandidateId = new Map<string, typeof run.memberFeatures>();
  for (const feature of run.memberFeatures) {
    const values = featuresByCandidateId.get(feature.candidateId) ?? [];
    values.push(feature);
    featuresByCandidateId.set(feature.candidateId, values);
  }

  const results = run.places
    .filter((place) => place.rank <= (run.effectiveK ?? 0))
    .sort((left, right) => left.rank - right.rank)
    .map((place) => {
      const candidate = candidateById.get(place.candidateId);
      if (!candidate || candidate.filterStatus !== 'ELIGIBLE') {
        throw new Error('Persisted recommendation result is inconsistent');
      }
      return {
        recommendationPlaceId: place.id,
        voteCount: voteSummary?.countsByPlaceId[place.id.toLowerCase()] ?? 0,
        rank: place.rank,
        canonicalCandidateKey: place.canonicalCandidateKey,
        candidate: {
          canonicalCandidateKey: candidate.canonicalCandidateKey,
          provider: candidate.provider,
          providerPlaceId: candidate.providerPlaceId,
          name: candidate.name,
          latitude: candidate.latitude,
          longitude: candidate.longitude,
          rating0To5: candidate.rating0To5,
          userRatingCount: candidate.userRatingCount,
        },
        avgEtaSeconds: place.avgEtaSeconds,
        maxEtaSeconds: place.maxEtaSeconds,
        etaRangeSeconds: place.etaRangeSeconds,
        memberEtas: (featuresByCandidateId.get(place.candidateId) ?? [])
          .filter((feature) => feature.routeStatus === 'OK')
          .sort((left, right) =>
            left.participantId.localeCompare(right.participantId),
          )
          .map((feature) => ({
            participantId: feature.participantId,
            etaSeconds: feature.etaSeconds,
          })),
        viewerFeature: privateFeature(
          actorId,
          featuresByCandidateId.get(place.candidateId) ?? [],
        ),
        scheduledOpeningStatus: place.scheduledOpeningStatus,
        closingEvidence: place.closingEvidence
          ? structuredClone(place.closingEvidence)
          : null,
        explanation: publicExplanation(place.explanation),
        ...(place.weatherEvidence?.availability === 'AVAILABLE' &&
          place.weatherEvidence.rainWarning &&
          place.weatherEvidence.forecastWindow && {
            weatherWarning: {
              code: place.weatherEvidence.rainWarning,
              forecastWindow: { ...place.weatherEvidence.forecastWindow },
            },
          }),
      };
    });

  const {
    candidates,
    memberFeatures,
    places,
    preferenceFingerprint,
    roundPreferenceSnapshot,
    ...metadata
  } = run;
  void preferenceFingerprint;
  void candidates;
  void memberFeatures;
  void places;
  const searchRadius = roundPreferenceSnapshot?.searchRadius;
  return {
    ...metadata,
    contextStatus,
    myVoteRecommendationPlaceId:
      voteSummary?.myVoteRecommendationPlaceId ?? null,
    results,
    ...(searchRadius && { searchRadius: { ...searchRadius } }),
  };
}

/** Legacy internal call sites use requester presentation only until migrated. */
export function presentRecommendationResult(
  run: RecommendationRunResult,
  contextStatus: RecommendationContextStatus,
) {
  return presentForViewer(run.requestedById, run, contextStatus);
}

function privateFeature(
  actorId: string,
  features: RecommendationRunResult['memberFeatures'],
) {
  const feature = features.find(
    (value) => value.participantId.toLowerCase() === actorId.toLowerCase(),
  );
  return feature
    ? {
        participantId: feature.participantId,
        matchedTags: feature.matchedTags.map((tag) => ({ ...tag })),
        travelUtility: feature.travelUtility,
        preferenceUtility: feature.preferenceUtility,
        placeQualityUtility: feature.placeQualityUtility,
        memberUtility: feature.memberUtility,
      }
    : null;
}

function publicExplanation(
  explanation: RecommendationPublicView['results'][number]['explanation'],
) {
  const privateFacts = new Set([
    'groupUtility',
    'candidateLeastMiseryUtility',
    'inclusionProbability',
  ]);
  return {
    ...structuredClone(explanation),
    facts: explanation.facts.filter((fact) => !privateFacts.has(fact.key)),
  };
}
