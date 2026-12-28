const assert = require('node:assert/strict');
const path = require('node:path');
const root = '../../src/bounded-contexts/recommendations/';
const service = (name) =>
  require(path.join(__dirname, root, 'application/services', name));
const domain = (name) => require(path.join(__dirname, root, 'domain', name));
const { recommendationConfigForEnvironment } = require(
  root + 'application/recommendation-config',
);
const { MemberUtilityService } = service('member-utility.service');
const { GroupRankerService } = service('group-ranker.service');
const { applyClosingPenalty } = service('closing-soon-adjuster');
const { travelOverrunRatio, applyTravelShadow } = service(
  'travel-limit-shadow',
);
const { budgetSignal, resolvePerPersonLowerBound, measureBudgetShadow } =
  service('budget-shadow');
const { amenityProfileForCategory, measurePlaceSuitabilityShadow } = service(
  'place-suitability-shadow',
);
const { daylightAtScheduledTime } = domain('daylight');
const { PARKING_OPTIONS, mergePlaceAmenities } = domain('place-amenities');
const { mergePlacePriceObservation } = domain('place-price-range');

const date = new Date('2026-12-28T12:00:00+07:00');
const price = (lower, basis = 'PER_PERSON', upper = null) => ({
  source: 'verified-place-price',
  basis,
  currency: 'VND',
  lowerNanos: BigInt(lower) * 1000000000n,
  upperNanos: upper === null ? null : BigInt(upper) * 1000000000n,
  observedAt: date,
});
const google = {
  ...price(120000),
  source: 'google-places-text-search',
  basis: undefined,
};
const prices = [
  [undefined, 'MISSING_RANGE'],
  [null, 'INVALID_RANGE'],
  ['CONFLICT', 'CONFLICTING_RANGE'],
  [google, 'UNKNOWN_UNIT'],
  [price(1), 'NOMINAL_RANGE'],
  ...['PER_HOUR', 'PER_GROUP', 'PER_ROOM'].map((unit) => [
    price(120000, unit),
    'NON_PERSON_UNIT',
  ]),
  [{ ...price(100), currency: 'USD' }, 'INVALID_RANGE'],
  [price(-1), 'INVALID_RANGE'],
  [price(100, 'PER_PERSON', 100), 'INVALID_RANGE'],
  [price(1, 'FREE_ADMISSION'), 'INVALID_RANGE'],
  [price(0, 'FREE_ADMISSION', 50), 'INVALID_RANGE'],
  [price(0, 'FREE_ADMISSION'), undefined],
  [price(100000), undefined],
];
const checks = [];
function check(name, actual, expected) {
  assert.deepEqual(actual, expected, name);
  checks.push(name);
}

for (const [i, limit] of [
  null,
  undefined,
  0,
  -1,
  1.5,
  Infinity,
  NaN,
].entries()) {
  check('invalid travel limit ' + i, travelOverrunRatio(1200, limit), null);
}
for (const [eta, ratio] of [
  [599, 0],
  [600, 0],
  [601, 1 / 600],
  [900, 0.5],
  [1200, 1],
  [1500, 1.5],
]) {
  check('travel boundary ' + eta, travelOverrunRatio(eta, 600), ratio);
  check(
    'travel penalty ' + eta,
    applyTravelShadow(
      [
        {
          participantId: 'u',
          canonicalCandidateKey: 'a',
          etaSeconds: eta,
          rankingUtility: 0.04,
        },
      ],
      new Map([['u', 600]]),
      new Map([['a', 0.02]]),
    )[0].rankingUtility,
    Math.max(0, 0.04 - 0.1 * Math.min(1, ratio)),
  );
}

for (const [i, [evidence, reason]] of prices.entries()) {
  check(
    'price eligibility ' + i,
    resolvePerPersonLowerBound(evidence).reason,
    reason,
  );
}
const lower = resolvePerPersonLowerBound(price(100000, 'PER_PERSON', 150000));
for (const [budget, signal] of [
  [99999, 'POSSIBLY_OVER'],
  [100000, 'NO_EVIDENCE_OVER'],
  [120000, 'NO_EVIDENCE_OVER'],
  [0, 'POSSIBLY_OVER'],
  [null, 'UNKNOWN'],
  [-1, 'UNKNOWN'],
  [1.5, 'UNKNOWN'],
  [2147483647, 'NO_EVIDENCE_OVER'],
  [2147483648, 'UNKNOWN'],
]) {
  check('budget boundary ' + budget, budgetSignal(budget, lower), signal);
}
check(
  'free admission / zero budget',
  budgetSignal(0, resolvePerPersonLowerBound(price(0, 'FREE_ADMISSION'))),
  'NO_EVIDENCE_OVER',
);
check(
  'price conflict',
  mergePlacePriceObservation(price(90000), price(100000)),
  'CONFLICT',
);
check(
  'group size evidence conflict',
  mergePlaceAmenities({ goodForGroups: true }, { goodForGroups: false })
    .goodForGroups,
  null,
);

const hcmc = { latitude: 10.77, longitude: 106.7 };
for (const [label, where, when, expected] of [
  ['noon', hcmc, date, 'DAYLIGHT'],
  ['night', hcmc, new Date('2026-12-28T21:00:00+07:00'), 'AFTER_DARK'],
  ['before sunrise', hcmc, new Date('2026-12-28T05:00:00+07:00'), 'AFTER_DARK'],
  ['missing timezone', { latitude: 21, longitude: 106 }, date, 'UNKNOWN'],
  [
    'valid timezone',
    { latitude: 21, longitude: 106, timeZoneId: 'Asia/Ho_Chi_Minh' },
    date,
    'DAYLIGHT',
  ],
  ['invalid timezone', { ...hcmc, timeZoneId: 'invalid' }, date, 'UNKNOWN'],
  ['invalid location', { latitude: 91, longitude: 106 }, date, 'UNKNOWN'],
  ['invalid date', hcmc, new Date(NaN), 'UNKNOWN'],
])
  check('daylight ' + label, daylightAtScheduledTime(where, when), expected);

function parkingStatus(evidence) {
  const values = PARKING_OPTIONS.map((key) => evidence?.[key]);
  if (values.includes(true)) return 'AVAILABLE';
  if (values.every((value) => value === false)) return 'REPORTED_UNAVAILABLE';
  return 'UNKNOWN';
}
const noParking = Object.fromEntries(
  PARKING_OPTIONS.map((key) => [key, false]),
);
for (const key of PARKING_OPTIONS)
  check('parking positive ' + key, parkingStatus({ [key]: true }), 'AVAILABLE');
check('parking all false', parkingStatus(noParking), 'REPORTED_UNAVAILABLE');
check(
  'parking partial false',
  parkingStatus({ freeParkingLot: false }),
  'UNKNOWN',
);
check(
  'parking conflict',
  parkingStatus(
    mergePlaceAmenities({ freeParkingLot: true }, { freeParkingLot: false }),
  ),
  'UNKNOWN',
);
check('parking missing', parkingStatus(), 'UNKNOWN');

const config = recommendationConfigForEnvironment('development');
const scorer = new MemberUtilityService(config);
const ranker = new GroupRankerService(config);
const strategy = 'fair-pareto-v1';
const weights = [];
for (const travel of [0, 0.025, 0.05, 0.075, 0.1])
  for (const group of [0, 0.025, 0.05])
    for (const budget of [0, 0.025, 0.05])
      weights.push({ travel, group, budget });

const groups = [
  'food',
  'coffee',
  'dessert',
  'bar',
  'entertainment',
  'live_music',
];
const lots = ['movie', 'mall', 'culture'];
for (const category of groups)
  check(
    'group category ' + category,
    amenityProfileForCategory(category),
    'groups',
  );
for (const category of lots)
  check(
    'parking category ' + category,
    amenityProfileForCategory(category),
    'parking',
  );
check('park profile', amenityProfileForCategory('park'), undefined);

const groupFlag = [true, false, null, undefined];
const limits = [600, 1200, null];
const cases = [];
for (const expected of [9, 10, 16])
  for (const stratum of [
    'near-tie',
    'eta-outlier',
    'preference-conflict',
    'no-exposure',
  ])
    for (const evidence of ['verified', 'google-only', 'mixed', 'missing'])
      for (const k of [1, 3, 5])
        for (const variant of [0, 1, 2])
          cases.push({ expected, stratum, evidence, k, variant });

function fixture(item) {
  const { expected, stratum, evidence, k, variant } = item;
  const seed = JSON.stringify(item);
  // Some accepted attendees lack a valid location. Group fit uses expected attendance.
  const n = [3, 6, expected][variant];
  const people = Array.from({ length: n }, (_, index) => ({
    id: 'p' + index,
    limit: stratum === 'no-exposure' ? null : limits[(index + variant) % 3],
    budget:
      stratum === 'no-exposure' || index % 3 === 2
        ? null
        : [90000, 140000][index % 3],
  }));
  const candidates = Array.from({ length: 5 }, (_, index) => {
    const category = [
      groups[variant],
      groups[variant + 3],
      'park',
      lots[variant],
      'coffee',
    ][index];
    const key = 'c' + index;
    const close = index === 1 && variant === 1 ? 0.075 : 0;
    return {
      ...hcmc,
      canonicalCandidateKey: key,
      taxonomyEvidence: {
        category,
        exposure: category === 'park' ? 'OUTDOOR' : 'UNKNOWN',
      },
      closingEvidence: { closingPenalty: close },
    };
  });
  const closeByKey = new Map(
    candidates.map((c) => [c.canonicalCandidateKey, c.closingEvidence]),
  );
  const raw = candidates.flatMap((c, j) =>
    people.map((p, i) => {
      const level =
        stratum === 'preference-conflict'
          ? ['high', 'avoid', 'normal'][(i + j) % 3]
          : 'normal';
      const eta =
        stratum === 'near-tie'
          ? 575 + 27 * j + 35 * ((i + j + variant) % 4)
          : stratum === 'eta-outlier'
            ? i === n - 1
              ? [1940, 900, 1200, 740, 1120][j]
              : 360 + 110 * j + 20 * (i % 4)
            : 500 + 85 * ((3 * i + 2 * j + variant) % 9);
      return scorer.score({
        participantId: p.id,
        canonicalCandidateKey: c.canonicalCandidateKey,
        etaSeconds: eta,
        distanceMeters: 1000,
        placeTags: [c.taxonomyEvidence.category],
        preferences: [{ tagCode: c.taxonomyEvidence.category, level }],
        rating0To5: [4.3, 4, 4.2, 4.1, 4.4][j],
        userRatingCount: 200,
      });
    }),
  );
  const features = applyClosingPenalty(raw, closeByKey);
  const budgets = new Map(people.map((p) => [p.id, p.budget]));
  const travelLimits = new Map(people.map((p) => [p.id, p.limit]));
  const amenities = new Map(
    candidates.map((c, j) => [
      c.canonicalCandidateKey,
      j === 3
        ? {
            parkingRequested: true,
            ...[{}, noParking, { paidParkingLot: true }][variant],
          }
        : {
            groupsRequested: true,
            goodForGroups: groupFlag[(j + variant + 1) % 4],
          },
    ]),
  );
  const priceRanges = new Map(
    candidates.flatMap((c, j) => {
      if (evidence === 'missing') return [];
      const verified =
        j === 2
          ? price(0, 'FREE_ADMISSION')
          : price([160000, 80000, 0, 120000, 180000][j]);
      return [
        [
          c.canonicalCandidateKey,
          evidence === 'google-only'
            ? google
            : evidence === 'mixed'
              ? [verified, google, verified, 'CONFLICT', null][j]
              : verified,
        ],
      ];
    }),
  );
  const baseline = ranker.rank(features, strategy, k, seed);
  return {
    seed,
    k,
    people,
    candidates,
    features,
    budgets,
    travelLimits,
    amenities,
    priceRanges,
    baseline,
  };
}

function policyInputs(f, expected) {
  const byKey = new Map(f.candidates.map((c) => [c.canonicalCandidateKey, c]));
  return f.features.map((feature) => {
    const key = feature.canonicalCandidateKey;
    const amenity = f.amenities.get(key);
    const c = byKey.get(key);
    const ratio = travelOverrunRatio(
      feature.etaSeconds,
      f.travelLimits.get(feature.participantId),
    );
    const budget = budgetSignal(
      f.budgets.get(feature.participantId),
      resolvePerPersonLowerBound(f.priceRanges.get(key)),
    );
    return {
      feature,
      ratio,
      budget,
      group:
        expected >= 10 &&
        amenityProfileForCategory(c.taxonomyEvidence.category) === 'groups' &&
        amenity.goodForGroups === false,
      closing: c.closingEvidence.closingPenalty,
    };
  });
}

function excessMinutes(rows, limits) {
  return rows.reduce(
    (sum, row) =>
      sum +
      ((row.ratio ?? 0) * (limits.get(row.feature.participantId) ?? 0)) / 60,
    0,
  );
}

const totals = new Map();
let sweepRankerCalls = 0;
for (const item of cases) {
  const f = fixture(item);
  const inputs = policyInputs(f, item.expected);
  const before = f.baseline[0];
  const first = (key) =>
    inputs.filter((row) => row.feature.canonicalCandidateKey === key);
  const beforeRows = first(before.canonicalCandidateKey);
  const rankings = new Map();
  for (const w of weights) {
    const adjusted = inputs.map((row) => {
      const travel = w.travel * Math.min(1, row.ratio ?? 0);
      const budget = row.budget === 'POSSIBLY_OVER' ? w.budget : 0;
      const group = row.group ? w.group : 0;
      return {
        ...row.feature,
        sharedClosingPenalty: row.closing,
        personalTravelPenalty: travel,
        personalBudgetPenalty: budget,
        rankingUtility: Math.max(
          0,
          row.feature.rankingUtility - travel - budget - group,
        ),
      };
    });
    const scoreKey = JSON.stringify(adjusted.map((row) => row.rankingUtility));
    const ranking =
      rankings.get(scoreKey) ?? ranker.rank(adjusted, strategy, item.k, f.seed);
    if (!rankings.has(scoreKey)) sweepRankerCalls++;
    rankings.set(scoreKey, ranking);
    const after = ranking[0];
    const afterRows = first(after.canonicalCandidateKey);
    const beforeTop = new Set(
      f.baseline.slice(0, item.k).map((c) => c.canonicalCandidateKey),
    );
    const baseLeast = f.baseline.find(
      (c) => c.canonicalCandidateKey === after.canonicalCandidateKey,
    ).leastMiseryUtility;
    const values = {
      top1Changed: Number(
        after.canonicalCandidateKey !== before.canonicalCandidateKey,
      ),
      topKNew: ranking
        .slice(0, item.k)
        .filter((c) => !beforeTop.has(c.canonicalCandidateKey)).length,
      travelKnown: afterRows.filter((r) => r.ratio !== null).length,
      travelBefore: beforeRows.filter((r) => r.ratio > 0).length,
      travelAfter: afterRows.filter((r) => r.ratio > 0).length,
      travelMinutesBefore: excessMinutes(beforeRows, f.travelLimits),
      travelMinutesAfter: excessMinutes(afterRows, f.travelLimits),
      budgetKnownBefore: beforeRows.filter((r) => r.budget !== 'UNKNOWN')
        .length,
      budgetKnownAfter: afterRows.filter((r) => r.budget !== 'UNKNOWN').length,
      budgetBefore: beforeRows.filter((r) => r.budget === 'POSSIBLY_OVER')
        .length,
      budgetAfter: afterRows.filter((r) => r.budget === 'POSSIBLY_OVER').length,
      groupBefore: Number(beforeRows[0].group),
      groupAfter: Number(afterRows[0].group),
      etaDelta: after.avgEtaSeconds - before.avgEtaSeconds,
      maxEtaDelta: after.maxEtaSeconds - before.maxEtaSeconds,
      maxEtaRegression: Number(
        after.maxEtaSeconds - before.maxEtaSeconds > 120,
      ),
      leastDelta: baseLeast - before.leastMiseryUtility,
      leastRegression: Number(baseLeast - before.leastMiseryUtility < -0.03),
    };
    if (item.evidence === 'google-only' || item.evidence === 'missing') {
      assert.equal(values.budgetKnownAfter, 0);
    }
    const policy = [w.travel, w.group, w.budget].join('/');
    for (const segment of [
      'all',
      item.stratum,
      'price:' + item.evidence,
      'size:' + item.expected,
      'k:' + item.k,
    ]) {
      const key = policy + ' ' + segment;
      const acc = totals.get(key) ?? { policy, segment, runs: 0 };
      acc.runs++;
      for (const [field, value] of Object.entries(values))
        acc[field] = (acc[field] ?? 0) + value;
      totals.set(key, acc);
    }
  }
}

const native = [];
for (const expected of [undefined, 9, 10, 16]) {
  const f = fixture({
    expected: expected ?? 10,
    stratum: 'near-tie',
    evidence: 'verified',
    k: 3,
    variant: 0,
  });
  for (const status of groupFlag) {
    const amenities = new Map(
      [...f.amenities].map(([key, value]) => [
        key,
        { ...value, goodForGroups: status },
      ]),
    );
    const group = measurePlaceSuitabilityShadow({
      ...f,
      amenities,
      expectedAttendeeCount: expected,
      scheduledAt: date,
      effectiveK: 3,
      ranker,
      strategy,
    });
    check(
      'group cutoff ' + expected + ' ' + status,
      group.penalizedCount,
      expected >= 10 && status === false ? 3 : 0,
    );
    check(
      'outdoor counted ' + expected + ' ' + status,
      group.byCategory.park.daylight,
      1,
    );
    check(
      'parking requested ' + expected + ' ' + status,
      group.byCategory.movie.parkingRequested,
      1,
    );
  }
}
for (const evidence of ['verified', 'google-only', 'mixed', 'missing']) {
  const f = fixture({
    expected: 10,
    stratum: 'near-tie',
    evidence,
    k: 3,
    variant: 0,
  });
  const measured = measureBudgetShadow({ ...f, ranker, strategy, topK: 3 });
  check(
    'native budget ' + evidence,
    measured.candidatesWithUsableRange,
    { verified: 5, 'google-only': 0, mixed: 2, missing: 0 }[evidence],
  );
  native.push({ evidence, measured });
}

const result = {
  node: process.version,
  strategy,
  checks,
  scenarios: cases.length,
  policies: weights.length,
  rankingEvaluations: cases.length * weights.length,
  sweepRankerCalls,
  totals: [...totals.values()],
  native,
};
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
