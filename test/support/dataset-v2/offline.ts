import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { RECOMMENDATION_CONFIG_DEV_V1 as config } from '../../../src/bounded-contexts/recommendations/application/recommendation-config';
import {
  GroupRankerService,
  type RankingStrategy,
} from '../../../src/bounded-contexts/recommendations/application/services/group-ranker.service';
import { MemberUtilityService } from '../../../src/bounded-contexts/recommendations/application/services/member-utility.service';

const seed = 20261218;
const strata = ['balanced', 'outlier', 'conflict'] as const;
const strategies: RankingStrategy[] = ['fair-pareto-v1', 'min-sum', 'min-max'];
const ranker = new GroupRankerService(config);
const utility = new MemberUtilityService(config);

function feature(
  candidate: string,
  member: string,
  eta: number,
  preference: 'high' | 'normal' | 'avoid',
) {
  return utility.score({
    participantId: member,
    canonicalCandidateKey: candidate,
    etaSeconds: eta,
    distanceMeters: eta * 4,
    placeTags: ['coffee'],
    preferences: [{ tagCode: 'coffee', level: preference }],
    rating0To5: 4.2,
    userRatingCount: 150,
  });
}

export function runOffline() {
  let state = seed;
  function integer(min: number, max: number) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return min + Math.floor((state / 2 ** 32) * (max - min + 1));
  }
  const oracle = [
    feature('A', 'p1', 300, 'normal'),
    feature('A', 'p2', 1500, 'normal'),
    feature('B', 'p1', 960, 'normal'),
    feature('B', 'p2', 960, 'normal'),
  ];
  assert.equal(
    ranker.rank(oracle, 'min-sum', 1, String(seed))[0].canonicalCandidateKey,
    'A',
  );
  assert.equal(
    ranker.rank(oracle, 'min-max', 1, String(seed))[0].canonicalCandidateKey,
    'B',
  );
  const snapshots = strata.flatMap((stratum) =>
    Array.from({ length: 50 }, (_, index) => {
      const id = stratum + '-' + (index + 1);
      const members = integer(2, 6);
      const candidates = integer(4, 9);
      const features = Array.from({ length: candidates }, (_, place) => {
        const baseEta = integer(300, 1500);
        const outlierEta = integer(1100, 3400);
        return Array.from({ length: members }, (_, person) =>
          feature(
            'place-' + place,
            'p-' + person,
            stratum === 'outlier' && person === members - 1
              ? outlierEta
              : baseEta + integer(-160, 160),
            stratum === 'conflict'
              ? (place + person) % 2
                ? 'high'
                : 'avoid'
              : 'normal',
          ),
        );
      }).flat();
      return { id, stratum, seed: seed + ':' + id, effectiveK: 3, features };
    }),
  );
  const results = snapshots.map(
    ({ id, stratum, seed: runSeed, features, effectiveK }) => ({
      id,
      stratum,
      rankings: strategies.map((strategy) => ({
        strategy,
        ranking: ranker.rank(features, strategy, effectiveK, runSeed),
      })),
    }),
  );
  const mean = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const summary = strata.map((stratum) => {
    const cases = results.filter((row) => row.stratum === stratum);
    return {
      stratum,
      n: cases.length,
      metrics: strategies.map((strategy, i) => ({
        strategy,
        averageEtaSeconds: mean(
          cases.map((row) => row.rankings[i].ranking[0].avgEtaSeconds),
        ),
        maximumEtaSeconds: mean(
          cases.map((row) => row.rankings[i].ranking[0].maxEtaSeconds),
        ),
        leastMiseryUtility: mean(
          cases.map((row) => row.rankings[i].ranking[0].leastMiseryUtility),
        ),
      })),
      pairwise: [
        [0, 1],
        [0, 2],
        [1, 2],
      ].map(([first, second]) => {
        const pairs = cases.map((row) =>
          [first, second].map((i) =>
            row.rankings[i].ranking
              .slice(0, 3)
              .map((rank) => rank.canonicalCandidateKey),
          ),
        );
        const changed = pairs.filter(([a, b]) => a[0] !== b[0]).length;
        return {
          a: strategies[first],
          b: strategies[second],
          changed,
          n: cases.length,
          top1ChangeRate: changed / cases.length,
          topKJaccard: mean(
            pairs.map(
              ([a, b]) =>
                a.filter((item) => b.includes(item)).length /
                new Set([...a, ...b]).size,
            ),
          ),
        };
      }),
    };
  });
  return {
    snapshots,
    results,
    report: {
      seed,
      config,
      generatorVersion: 'ranker-sim-v1',
      cases: snapshots.length,
      oracle: { minSum: 'A', minMax: 'B' },
      snapshotsSha256: createHash('sha256')
        .update(JSON.stringify(snapshots))
        .digest('hex'),
      strata: summary,
      scope:
        'Synthetic sensitivity analysis; no feedback labels or user population inference.',
    },
  };
}
