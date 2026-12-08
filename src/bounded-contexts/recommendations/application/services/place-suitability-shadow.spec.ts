import { daylightAtScheduledTime } from '../../domain/daylight';
import {
  mergePlaceAmenities,
  type PlaceAmenities,
} from '../../domain/place-amenities';
import { recommendationConfigForEnvironment } from '../recommendation-config';
import {
  GroupRankerService,
  type RankingStrategy,
} from './group-ranker.service';
import { measurePlaceSuitabilityShadow } from './place-suitability-shadow';
import type { EligibleCandidate } from './candidate-filter';
import type { MemberFeature } from './member-utility.service';

describe('E4 place suitability', () => {
  const park = { latitude: 10.7731, longitude: 106.691 };
  const scheduledAt = new Date('2026-12-05T18:30:00+07:00');

  it('reports day and night across a local sunrise and rejects absent or invalid timezone', () => {
    expect(daylightAtScheduledTime(park, scheduledAt)).toBe('AFTER_DARK');
    expect(
      daylightAtScheduledTime(park, new Date('2026-12-05T12:00:00+07:00')),
    ).toBe('DAYLIGHT');
    expect(
      daylightAtScheduledTime(park, new Date('2026-12-05T05:55:00+07:00')),
    ).toBe('AFTER_DARK');
    expect(
      daylightAtScheduledTime(park, new Date('2026-12-05T06:15:00+07:00')),
    ).toBe('DAYLIGHT');
    expect(
      daylightAtScheduledTime({ latitude: 0, longitude: 0 }, scheduledAt),
    ).toBe('UNKNOWN');
    expect(
      daylightAtScheduledTime(
        { ...park, timeZoneId: 'Invalid/Zone' },
        scheduledAt,
      ),
    ).toBe('UNKNOWN');
  });

  it('merges negative and missing evidence conservatively and keeps conflicts unknown', () => {
    const negative = mergePlaceAmenities(
      { groupsRequested: true },
      { goodForGroups: false },
    );
    expect(negative).toEqual({ groupsRequested: true, goodForGroups: false });
    const conflict = mergePlaceAmenities(negative, {
      goodForGroups: true,
      parkingRequested: true,
      paidGarageParking: true,
    });
    expect(
      mergePlaceAmenities(conflict, { goodForGroups: false }),
    ).toMatchObject({
      goodForGroups: null,
      parkingRequested: true,
      paidGarageParking: true,
    });
  });

  it.each<RankingStrategy>(['min-sum', 'min-max', 'fair-pareto-v1'])(
    'applies a shared shadow penalty for a group of 12 with only 8 route members (%s)',
    (strategy) => {
      const ranker = new GroupRankerService(
        recommendationConfigForEnvironment('test'),
      );
      const keys = ['a-combined', 'b-unknown', 'c-park', 'd-mall'];
      const features = keys.flatMap((canonicalCandidateKey, index) =>
        Array.from(
          { length: 8 },
          (_, member) =>
            ({
              canonicalCandidateKey,
              participantId: String(member),
              etaSeconds: 100 + index,
              memberUtility: 0.8 - index / 1000,
              rankingUtility: 0.78 - index / 1000,
              sharedClosingPenalty: 0.02,
              personalBudgetPenalty: 0.01,
              personalTravelPenalty: 0.01,
            }) as MemberFeature,
        ),
      );
      const candidates = keys.map(
        (canonicalCandidateKey, index) =>
          ({
            ...park,
            canonicalCandidateKey,
            taxonomyEvidence: {
              category: ['food', 'food', 'park', 'mall'][index],
              exposure: index === 2 ? 'OUTDOOR' : 'INDOOR',
            },
          }) as EligibleCandidate,
      );
      const amenities = new Map<string, PlaceAmenities>([
        [
          keys[0],
          { groupsRequested: true, goodForGroups: false, reservable: false },
        ],
        [keys[1], { groupsRequested: true }],
        [keys[3], { parkingRequested: true, paidGarageParking: true }],
      ]);
      const baseline = ranker.rank(features, strategy, 1, 'fixture');
      const input = {
        features,
        candidates,
        amenities,
        scheduledAt,
        baseline,
        ranker,
        effectiveK: 1,
        strategy,
        seed: 'fixture',
      };
      const shadow = measurePlaceSuitabilityShadow({
        ...input,
        expectedAttendeeCount: 12,
      });
      expect(shadow).toMatchObject({
        penalizedCount: 1,
        topKEntriesChanged: 1,
        baseline: { unknownGroupFit: 0 },
        shadow: { unknownGroupFit: 1 },
        byCategory: {
          food: { groupsRequested: 2, goodForGroupsKnown: 1 },
          park: { afterDark: 1 },
          mall: { parkingKnown: 1 },
        },
      });
      expect(
        measurePlaceSuitabilityShadow({
          ...input,
          features: [...features].reverse(),
          expectedAttendeeCount: 12,
        }),
      ).toEqual(shadow);
      expect(
        measurePlaceSuitabilityShadow({ ...input, expectedAttendeeCount: 8 }),
      ).toMatchObject({ penalizedCount: 0, topKEntriesChanged: 0 });
      const adjusted = ranker.rank(
        features,
        strategy,
        1,
        'fixture',
        new Map([[keys[0], 0.05]]),
      );
      expect(
        adjusted.find((item) => item.canonicalCandidateKey === keys[0])
          ?.groupUtility,
      ).toBeCloseTo(0.73);
    },
  );
});
