import {
  applyTravelShadow,
  measureTravelShadow,
  travelOverrunRatio,
} from './travel-limit-shadow';
import { GroupRankerService } from './group-ranker.service';
import {
  MemberUtilityService,
  type MemberFeature,
} from './member-utility.service';
import { RECOMMENDATION_CONFIG_DEV_V1 as config } from '../recommendation-config';

describe('E1b travel threshold shadow', () => {
  const score = new MemberUtilityService(config);
  const ranker = new GroupRankerService(config);
  const strategies = ['min-sum', 'min-max', 'fair-pareto-v1'] as const;
  const feature = (
    participantId: string,
    canonicalCandidateKey: string,
    etaSeconds: number,
  ) =>
    score.score({
      participantId,
      canonicalCandidateKey,
      etaSeconds,
      distanceMeters: 1000,
      placeTags: [],
      preferences: [],
      rating0To5: null,
      userRatingCount: null,
    });

  it('has explicit below, at, over and missing limits', () => {
    expect([299, 300, 450].map((eta) => travelOverrunRatio(eta, 300))).toEqual([
      0, 0, 0.5,
    ]);
    expect(
      [undefined, null, 0, -1, 0.5].map((limit) =>
        travelOverrunRatio(300, limit),
      ),
    ).toEqual([null, null, null, null, null]);
  });

  it('does not change routes, drop candidates, or depend on the member used to read the shared closing penalty', () => {
    const features = [
      feature('a', 'x', 200),
      feature('b', 'x', 400),
      feature('a', 'y', 120),
      feature('b', 'y', 500),
    ];
    const limits = new Map([
      ['a', 80],
      ['b', 350],
    ]);
    const closing = new Map([
      ['x', 0.05],
      ['y', 0],
    ]);
    const baseline = features.map((item) => ({
      ...item,
      rankingUtility:
        item.rankingUtility - closing.get(item.canonicalCandidateKey)!,
    }));
    const shadow = applyTravelShadow(baseline, limits, closing);
    expect(shadow.map((item) => item.etaSeconds)).toEqual(
      features.map((item) => item.etaSeconds),
    );
    expect(shadow[0]).toMatchObject({
      personalTravelPenalty: 0.1,
      sharedClosingPenalty: 0.05,
    });
    for (const strategy of strategies) {
      const ordered = (items: MemberFeature[]) =>
        ranker.rank(items, strategy, 2, 'fixture');
      expect(ordered([...shadow].reverse())).toEqual(ordered(shadow));
      expect(ordered(shadow)).toHaveLength(2);
    }
    expect(applyTravelShadow(baseline, new Map(), closing)).toBe(baseline);
  });

  it.each([
    { segment: '2_to_4', memberCount: 2, covered: 1 },
    { segment: '5_to_9', memberCount: 5, covered: 2 },
    { segment: '10_plus', memberCount: 10, covered: 0 },
  ])(
    'reports privacy-safe deterministic shadow by segment ($segment)',
    ({ segment, memberCount, covered }) => {
      const ids = Array.from({ length: memberCount }, (_, i) => String(i));
      const limits = new Map(
        ids.map((id, i) => [id, i < covered ? 200 : null]),
      );
      const features = ids.flatMap((id, i) => [
        feature(id, 'x', i < covered ? 360 : 280),
        feature(id, 'y', i < covered ? 250 : 420),
        feature(id, 'z', 500),
      ]);
      const reports = strategies.map((strategy) => {
        const seed = 'E1-segment-fixture-v1';
        const baseline = ranker.rank(features, strategy, 2, seed);
        return {
          strategy,
          ...measureTravelShadow({
            features,
            limits,
            strategy,
            ranker,
            baseline,
            seed,
            topK: 2,
            closing: new Map(),
          }),
        };
      });
      for (const report of reports) {
        expect(report).toMatchObject({
          members: memberCount,
          known: covered,
          unknown: memberCount - covered,
        });
        expect(report.baseline?.withKnownLimit).toBe(covered);
      }
      if (process.env.RECOMMENDATION_E1_REPORT === '1') {
        process.stdout.write(
          `E1_SEGMENT_REPORT ${JSON.stringify({ segment, reports })}\n`,
        );
      }
    },
  );
});
