import { matchGroupPreferences } from './group-category-plan';
import { RecommendationError } from '../../domain/recommendation.error';
import type { EligibleCandidate } from './candidate-filter';
import type { MemberFeatureInput } from './member-utility.service';
import type { RoutableCandidate } from './route-matrix.service';

export interface FeatureMember {
  participantId: string;
  preferences: Array<{ tagCode: string; level: 'high' | 'normal' | 'avoid' }>;
}

export const BASELINE_FEATURE_SCHEMA = 'recommendation-features-v1';
export const GROUP_FEATURE_SCHEMA = 'recommendation-features-e1a-v1';

export class FeatureBuilder {
  readonly schemaVersion = BASELINE_FEATURE_SCHEMA;

  build(
    members: FeatureMember[],
    candidates: EligibleCandidate[],
    routableCandidates: RoutableCandidate[],
  ): MemberFeatureInput[] {
    const memberById = new Map(
      members.map((member) => [member.participantId, member]),
    );
    const candidateByKey = new Map(
      candidates.map((candidate) => [
        candidate.canonicalCandidateKey,
        candidate,
      ]),
    );
    return routableCandidates.flatMap((routable) => {
      const candidate = candidateByKey.get(routable.canonicalCandidateKey);
      if (!candidate) invalidFeature();
      return routable.routes.map((route) => {
        const member = memberById.get(route.participantId);
        if (!member) invalidFeature();
        return {
          participantId: route.participantId,
          canonicalCandidateKey: route.canonicalCandidateKey,
          etaSeconds: route.etaSeconds,
          distanceMeters: route.distanceMeters,
          staticDurationSeconds: route.staticDurationSeconds,
          placeTags: candidate.taxonomyEvidence
            ? matchGroupPreferences(
                candidate.normalizedTags,
                member.preferences,
              )
            : [...candidate.normalizedTags],
          preferences: member.preferences.map((value) => ({ ...value })),
          rating0To5: candidate.rating0To5 ?? null,
          userRatingCount: candidate.userRatingCount ?? null,
        };
      });
    });
  }
}

function invalidFeature(): never {
  throw new RecommendationError(
    'INVALID_RECOMMENDATION_NUMERIC',
    'Feature input does not match the validated route matrix',
  );
}
