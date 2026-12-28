const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const base = '../../src/bounded-contexts/recommendations/';
const service = (name) => require(base + 'application/services/' + name);
const { rankWithPenalties } = service('rank-with-penalties');
const { GroupRankerService } = service('group-ranker.service');
const { travelOverrunRatio } = service('travel-limit-shadow');
const { budgetSignal, resolvePerPersonLowerBound } = service('budget-shadow');
const { amenityProfileForCategory } = service('place-suitability-shadow');
const { daylightAtScheduledTime } = require(base + 'domain/daylight');
const { mergePlaceAmenities, PARKING_OPTIONS } = require(
  base + 'domain/place-amenities',
);
const { RECOMMENDATION_CONFIG_DEV_V1: config } = require(
  base + 'application/recommendation-config',
);
const { runOffline } = require('./dataset-v2/offline');
const { scenarios } = require('./dataset-v2/scenarios');

const strategy = 'fair-pareto-v1';
const variants = {
  travel: { travel: 0.075, group: 0, budget: 0 },
  group: { travel: 0, group: 0.025, budget: 0 },
  budgetDiagnostic: { travel: 0, group: 0, budget: 0.025 },
  combined: { travel: 0.075, group: 0.025, budget: 0 },
  travelGuarded: { travel: 0.075, group: 0, budget: 0, guard: true },
};
const currentVariants = {
  groupFromTwoFixed: { group: 0.025, fullSize: 2 },
  groupFromTwoFullAtEight: { group: 0.025, fullSize: 8 },
  groupFromTwoFullAtTen: { group: 0.025, fullSize: 10 },
  groupFromTwoFullAtTwelve: { group: 0.025, fullSize: 12 },
  groupFromTwoQuadratic: { group: 0.025, fullSize: 10, groupExponent: 2 },
  travelAndBudget: { travel: 0.075, budget: 0.025 },
  groupDaylightParking: {
    group: 0.025,
    fullSize: 10,
    daylight: 0.01,
    parking: 0.01,
  },
  combinedV3: {
    travel: 0.075,
    group: 0.025,
    fullSize: 10,
    budget: 0.025,
    daylight: 0.01,
    parking: 0.01,
    guard: 'v3',
  },
};
for (const weight of [0, 0.005, 0.01, 0.015, 0.025]) {
  currentVariants['daylight_' + weight] = { daylight: weight };
  currentVariants['parking_' + weight] = { parking: weight };
}
const gates = {
  leastLoss: 0.03,
  maxEtaIncrease: 120,
  travelMinutesReductionPct: 5,
  escalationsAllowedPct: 2,
  groupReductionPct: 20,
};
function rng(seed) {
  let state = seed >>> 0;
  return (max) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * max);
  };
}
function priceFromFixture(p) {
  if (!p) return undefined;
  return {
    currency: 'VND',
    lowerNanos: BigInt(p.lowerVnd) * 1000000000n,
    upperNanos:
      p.upperVnd === undefined ? null : BigInt(p.upperVnd) * 1000000000n,
    source:
      p.basis === 'GOOGLE_UNKNOWN'
        ? 'google-places-text-search'
        : 'verified-place-price',
    basis: p.basis,
  };
}
function loadTrace(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const grouped = new Map();
  for (const line of raw.trim().split(/\r?\n/)) {
    const event = JSON.parse(line);
    const list = grouped.get(event.executionId) ?? [];
    list.push(event);
    grouped.set(event.executionId, list);
  }
  const byScenario = new Map(scenarios.map((s) => [s.id, s]));
  const cases = [];
  for (const events of grouped.values()) {
    const read = (stage) => events.findLast((e) => e.stage === stage)?.evidence;
    const ranked = read('ranking');
    if (!ranked || read('finish')?.status !== 'COMPLETED') continue;
    const { scenarioId, variantId, familyId } = events[0];
    const scenario = byScenario.get(scenarioId);
    assert(scenario, scenarioId);
    const fixture =
      scenario.variants?.find((v) => v.id === variantId)?.fixture ??
      scenario.fixture;
    const context = read('planner').context;
    const venues = new Map();
    for (const r of read('filter').weatherPolicy.candidates) {
      venues.set(r.canonicalCandidateKey, {
        ...r,
        price: priceFromFixture(fixture?.prices?.[r.providerPlaceId]),
      });
    }
    for (const event of events.filter((e) => e.stage === 'places')) {
      for (const p of event.evidence.occurrences) {
        const v = venues.get(p.canonicalCandidateKey);
        if (v && p.amenities)
          v.amenities = mergePlaceAmenities(v.amenities, p.amenities);
      }
    }
    cases.push({
      id: events[0].executionId,
      segment: familyId,
      config: read('start').config,
      features: ranked.features,
      seed: ranked.seed,
      k: ranked.effectiveK,
      venues,
      expected: context.acceptedMemberCount,
      time: new Date(context.scheduledAt),
      people: new Map(
        context.members.map((m) => [
          m.participantId,
          {
            limit: m.maxTravelSeconds,
            budget: m.budgetVnd,
            mode: m.travelMode,
          },
        ]),
      ),
      observed: ranked.ranking.map((r) => r.canonicalCandidateKey),
    });
  }
  assert(cases.length > 100, 'Trace must contain a complete mock benchmark');
  return {
    cases,
    executions: grouped.size,
    sha256: createHash('sha256').update(raw).digest('hex'),
  };
}
function independentCases() {
  const { snapshots, report } = runOffline();
  const pick = rng(2026122802);
  return {
    sourceSha256: report.snapshotsSha256,
    cases: snapshots.map((run, index) => {
      const people = new Map();
      const venues = new Map();
      for (const f of run.features) {
        if (!people.has(f.participantId))
          people.set(f.participantId, {
            limit: [null, 600, 900, 1200, 1500, 1800][pick(6)],
            budget: [null, 80000, 140000, 200000][pick(4)],
            mode: pick(2) ? 'DRIVE' : 'TWO_WHEELER',
          });
        if (!venues.has(f.canonicalCandidateKey)) {
          const category = ['coffee', 'food', 'park', 'mall', 'movie'][pick(5)];
          const observation = {
            category,
            exposure: category === 'park' ? 'OUTDOOR' : 'UNKNOWN',
          };
          const goodForGroups = [undefined, null, true, false][pick(4)];
          // Use high bits to avoid the short periods of the RNG's low bits.
          const value = pick(6);
          venues.set(f.canonicalCandidateKey, {
            latitude: 10.77,
            longitude: 106.7,
            taxonomyEvidence: observation,
            amenities: {
              ...(value === 4
                ? Object.fromEntries(
                    PARKING_OPTIONS.map((option) => [option, false]),
                  )
                : {}),
              goodForGroups,
              paidParkingLot:
                value === 4 ? false : [true, false, undefined][pick(3)],
            },
            price:
              value >= 4
                ? undefined
                : priceFromFixture({
                    basis: value === 3 ? 'GOOGLE_UNKNOWN' : 'PER_PERSON',
                    lowerVnd: [70000, 125000, 210000, 140000][value],
                  }),
          });
        }
      }
      return {
        id: run.id,
        segment: run.stratum,
        config,
        features: run.features,
        k: run.effectiveK,
        seed: run.seed,
        people,
        venues,
        expected: [2, 4, 6, 9, 10, 16][index % 6],
        time: new Date(
          index % 2 ? '2026-12-19T12:00:00+07:00' : '2026-12-19T21:00:00+07:00',
        ),
      };
    }),
  };
}
function parking(evidence) {
  const values = PARKING_OPTIONS.map((option) => evidence?.[option]);
  if (values.includes(true)) return 'knownAvailable';
  return values.every((v) => v === false) ? 'allOptionsFalse' : 'unknown';
}
function pct(x, y) {
  return y ? (100 * x) / y : null;
}
function total(rows, key) {
  return rows.reduce((sum, row) => sum + row[key], 0);
}
function assess(c, coverage) {
  const ranker = new GroupRankerService(c.config);
  const getRank = (features) => ranker.rank(features, strategy, c.k, c.seed);
  const baseline = getRank(c.features);
  if (c.observed)
    assert.deepEqual(
      baseline.map((r) => r.canonicalCandidateKey),
      c.observed,
      c.id,
    );
  const byKey = new Map(baseline.map((b) => [b.canonicalCandidateKey, b]));
  const groups = new Map();
  for (const f of c.features) {
    const v = c.venues.get(f.canonicalCandidateKey);
    assert(v, c.id);
    const p = c.people.get(f.participantId);
    assert(p, c.id);
    const ratio = travelOverrunRatio(f.etaSeconds, p.limit);
    const b = budgetSignal(p.budget, resolvePerPersonLowerBound(v.price));
    const g =
      c.expected >= 10 &&
      amenityProfileForCategory(v.taxonomyEvidence?.category) === 'groups' &&
      v.amenities?.goodForGroups === false;
    const group = groups.get(f.canonicalCandidateKey) ?? [];
    group.push({
      f,
      ratio,
      excess: ratio === null ? 0 : ratio * p.limit,
      budget: b,
      group: g,
      negativeGroupFit:
        amenityProfileForCategory(v.taxonomyEvidence?.category) === 'groups' &&
        v.amenities?.goodForGroups === false,
      afterDark:
        v.taxonomyEvidence?.exposure === 'OUTDOOR' &&
        daylightAtScheduledTime(v, c.time) === 'AFTER_DARK',
      noParking:
        p.mode === 'DRIVE' &&
        amenityProfileForCategory(v.taxonomyEvidence?.category) === 'parking' &&
        PARKING_OPTIONS.every((option) => v.amenities?.[option] === false),
      closing: v.closingEvidence?.closingPenalty ?? 0,
    });
    groups.set(f.canonicalCandidateKey, group);
  }
  const summarize = (key) => {
    const g = groups.get(key),
      b = byKey.get(key);
    return {
      travelKnown: g.filter((r) => r.ratio !== null).length,
      travelOver: g.filter((r) => r.excess > 0).length,
      minutes: total(g, 'excess') / 60,
      budgetKnown: g.filter((r) => r.budget !== 'UNKNOWN').length,
      budgetOver: g.filter((r) => r.budget === 'POSSIBLY_OVER').length,
      group: Number(g[0].group),
      daylight: Number(g[0].afterDark),
      parking: g.filter((row) => row.noParking).length,
      groupFromTwo: Number(g[0].negativeGroupFit),
      maxEta: b.maxEtaSeconds,
      meanEta: b.avgEtaSeconds,
      least: b.leastMiseryUtility,
    };
  };
  for (const { canonicalCandidateKey: key } of baseline.slice(0, c.k)) {
    const v = c.venues.get(key);
    if (v.taxonomyEvidence?.exposure === 'OUTDOOR') {
      const state = daylightAtScheduledTime(v, c.time);
      coverage.daylight[state] = (coverage.daylight[state] ?? 0) + 1;
    }
    if (
      amenityProfileForCategory(v.taxonomyEvidence?.category) === 'parking' &&
      [...c.people.values()].some((p) => p.mode === 'DRIVE')
    ) {
      const state = parking(v.amenities);
      coverage.parking[state] = (coverage.parking[state] ?? 0) + 1;
    }
  }
  const before = summarize(baseline[0].canonicalCandidateKey);
  return Object.fromEntries(
    Object.entries({ ...variants, ...currentVariants }).map(([name, w]) => {
      const groupFactor = w.fullSize
        ? Math.min(1, Math.max(0, (c.expected - 1) / (w.fullSize - 1))) **
          (w.groupExponent ?? 1)
        : 1;
      const start = performance.now();
      const adjusted = [...groups.values()].flat().map((r) => ({
        ...r.f,
        sharedClosingPenalty: r.closing,
        rankingUtility: Math.max(
          0,
          r.f.rankingUtility -
            (w.travel ?? 0) * Math.min(1, r.ratio ?? 0) -
            (w.group ?? 0) *
              groupFactor *
              Number(w.fullSize ? r.negativeGroupFit : r.group) -
            (w.budget ?? 0) * Number(r.budget === 'POSSIBLY_OVER') -
            (w.daylight ?? 0) * Number(r.afterDark) -
            (w.parking ?? 0) * Number(r.noParking),
        ),
      }));
      let ranked = getRank(adjusted);
      let after = summarize(ranked[0].canonicalCandidateKey);
      const rejected =
        !!w.guard &&
        ((w.guard === 'v3'
          ? after.minutes > before.minutes
          : after.minutes >= before.minutes) ||
          after.travelOver > before.travelOver ||
          after.maxEta - before.maxEta > gates.maxEtaIncrease ||
          before.least - after.least > gates.leastLoss);
      const blockedChange =
        rejected &&
        ranked[0].canonicalCandidateKey !== baseline[0].canonicalCandidateKey;
      if (rejected) {
        ranked = baseline;
        after = before;
      }
      const ms = performance.now() - start;
      const keys = new Set(
        baseline.slice(0, c.k).map((r) => r.canonicalCandidateKey),
      );
      return [
        name,
        {
          before,
          after,
          ms,
          blockedChange: Number(blockedChange),
          changed: Number(
            ranked[0].canonicalCandidateKey !==
              baseline[0].canonicalCandidateKey,
          ),
          entries: ranked
            .slice(0, c.k)
            .filter((r) => !keys.has(r.canonicalCandidateKey)).length,
          etaRegression: Number(
            after.maxEta - before.maxEta > gates.maxEtaIncrease,
          ),
          leastRegression: Number(before.least - after.least > gates.leastLoss),
        },
      ];
    }),
  );
}
function interval(rows) {
  const pick = rng(2026122803);
  const diffs = rows.map((r) => r.after.minutes - r.before.minutes);
  const samples = Array.from(
    { length: 2000 },
    () =>
      diffs.reduce((acc) => acc + diffs[pick(diffs.length)], 0) / diffs.length,
  );
  samples.sort((a, b) => a - b);
  return [samples[50], samples[1949]];
}
function summary(rows, bootstrap) {
  const before = rows.map((r) => r.before),
    after = rows.map((r) => r.after);
  const pair = (key) => [total(before, key), total(after, key)];
  const minutes = pair('minutes'),
    group = pair('group');
  const etaRegression = total(rows, 'etaRegression'),
    leastRegression = total(rows, 'leastRegression');
  const travelOver = pair('travelOver');
  const latencies = rows.map((r) => r.ms).sort((a, b) => a - b);
  const safety =
    (Math.max(etaRegression, leastRegression) * 100) / rows.length <=
    gates.escalationsAllowedPct;
  return {
    n: rows.length,
    top1: total(rows, 'changed'),
    newTopK: total(rows, 'entries'),
    blockedTop1: total(rows, 'blockedChange'),
    travelKnown: pair('travelKnown'),
    travelOver,
    minutes,
    budgetKnown: pair('budgetKnown'),
    budgetOver: pair('budgetOver'),
    group,
    groupFromTwo: pair('groupFromTwo'),
    daylight: pair('daylight'),
    parking: pair('parking'),
    etaRegression,
    leastRegression,
    minutesDelta95: bootstrap ? interval(rows) : null,
    cpuP95Ms: latencies[Math.ceil(rows.length * 0.95) - 1],
    travelNumericalGate:
      safety &&
      travelOver[1] <= travelOver[0] &&
      pct(minutes[0] - minutes[1], minutes[0]) >=
        gates.travelMinutesReductionPct,
    groupNumericalGate:
      safety &&
      travelOver[1] <= travelOver[0] &&
      minutes[1] <= minutes[0] &&
      pct(group[0] - group[1], group[0]) >= gates.groupReductionPct,
  };
}
function study(cases, bootstrap) {
  const coverage = { daylight: {}, parking: {} };
  const buckets = new Map();
  for (const c of cases) {
    const result = assess(c, coverage);
    for (const segment of [
      'all',
      c.segment,
      'size:' + (c.expected >= 10 ? '10+' : '<10'),
      'attendees:' +
        (c.expected <= 2
          ? '2'
          : c.expected <= 4
            ? '3-4'
            : c.expected <= 6
              ? '5-6'
              : c.expected <= 9
                ? '7-9'
                : c.expected <= 15
                  ? '10-15'
                  : '16+'),
    ]) {
      const rows = buckets.get(segment) ?? [];
      rows.push(result);
      buckets.set(segment, rows);
    }
  }
  return {
    coverage,
    summary: Object.fromEntries(
      [...buckets].map(([segment, rows]) => [
        segment,
        Object.fromEntries(
          Object.keys({ ...variants, ...currentVariants }).map((name) => [
            name,
            summary(
              rows.map((r) => r[name]),
              bootstrap && segment === 'all',
            ),
          ]),
        ),
      ]),
    ),
  };
}
function checkDisplayEvidence() {
  const place = {
    latitude: 10.77,
    longitude: 106.7,
    timeZoneId: 'Asia/Ho_Chi_Minh',
  };
  const night = new Date('2026-12-19T21:00:00+07:00');
  const day = new Date('2026-12-19T12:00:00+07:00');
  const displayDaylight = (venue, scheduledAt) => {
    if (venue.taxonomyEvidence?.exposure !== 'OUTDOOR') return null;
    const state = daylightAtScheduledTime(venue, scheduledAt);
    return state === 'AFTER_DARK' ? 'AFTER_DARK' : null;
  };
  const displayParking = (venue, modes) => {
    if (!modes.includes('DRIVE')) return null;
    if (
      amenityProfileForCategory(venue.taxonomyEvidence?.category) !== 'parking'
    )
      return null;
    return parking(venue.amenities);
  };
  const park = {
    ...place,
    taxonomyEvidence: { category: 'park', exposure: 'OUTDOOR' },
  };
  const mall = {
    ...place,
    taxonomyEvidence: { category: 'mall', exposure: 'INDOOR' },
  };
  const contradictory = mergePlaceAmenities(
    { paidParkingLot: true },
    { paidParkingLot: false },
  );
  const none = Object.fromEntries(PARKING_OPTIONS.map((key) => [key, false]));
  const cases = [
    ['outdoor at night', displayDaylight(park, night), 'AFTER_DARK'],
    ['rescheduled to noon', displayDaylight(park, day), null],
    [
      'same instant different offset',
      displayDaylight(park, new Date('2026-12-19T14:00:00Z')),
      'AFTER_DARK',
    ],
    ['indoor at night', displayDaylight(mall, night), null],
    [
      'unknown daylight',
      displayDaylight({ ...park, timeZoneId: 'invalid' }, night),
      null,
    ],
    [
      'car parking available',
      displayParking({ ...mall, amenities: { paidParkingLot: true } }, [
        'DRIVE',
      ]),
      'knownAvailable',
    ],
    [
      'partial false',
      displayParking({ ...mall, amenities: { paidParkingLot: false } }, [
        'DRIVE',
      ]),
      'unknown',
    ],
    [
      'all false',
      displayParking({ ...mall, amenities: none }, ['DRIVE']),
      'allOptionsFalse',
    ],
    [
      'contradictory parking',
      displayParking({ ...mall, amenities: contradictory }, ['DRIVE']),
      'unknown',
    ],
    [
      'two-wheeler',
      displayParking({ ...mall, amenities: { paidParkingLot: true } }, [
        'TWO_WHEELER',
      ]),
      null,
    ],
    ['category without parking profile', displayParking(park, ['DRIVE']), null],
  ];
  for (const [label, actual, expected] of cases)
    assert.equal(actual, expected, label);
  return cases.map(([label]) => label);
}
function compareProductionRanking(cases) {
  return Object.fromEntries(
    ['min-sum', 'min-max', 'fair-pareto-v1'].map((strategy) => {
      let changedTop1 = 0;
      let changedTopK = 0;
      let adjustedFeatures = 0;
      for (const c of cases) {
        const evaluatedAt = new Date('2026-12-19T00:00:00Z');
        const result = rankWithPenalties({
          features: c.features,
          candidates: [...c.venues].map(([key, venue]) => ({
            ...venue,
            canonicalCandidateKey: key,
          })),
          members: [...c.people].map(([participantId, p]) => ({
            participantId,
            maxTravelSeconds: p.limit,
            travelMode: p.mode,
          })),
          budgets: new Map([...c.people].map(([key, p]) => [key, p.budget])),
          prices: new Map(
            [...c.venues].map(([key, venue]) => [
              key,
              venue.price && {
                ...venue.price,
                observedAt: new Date(evaluatedAt.getTime() - 1),
                expiresAt: new Date(evaluatedAt.getTime() + 1),
              },
            ]),
          ),
          amenities: new Map(
            [...c.venues].map(([key, venue]) => [key, venue.amenities]),
          ),
          expectedAttendeeCount: c.expected,
          scheduledAt: c.time,
          evaluatedAt,
          ranker: new GroupRankerService(c.config),
          strategy,
          topK: c.k,
          seed: c.seed,
        });
        if (
          result.ranking[0]?.canonicalCandidateKey !==
          result.baseline[0]?.canonicalCandidateKey
        )
          changedTop1++;
        const baselineKeys = new Set(
          result.baseline
            .slice(0, c.k)
            .map((item) => item.canonicalCandidateKey),
        );
        changedTopK += result.ranking
          .slice(0, c.k)
          .filter(
            (item) => !baselineKeys.has(item.canonicalCandidateKey),
          ).length;
        adjustedFeatures += result.features.filter(
          (feature, i) =>
            feature.rankingUtility !== c.features[i].rankingUtility,
        ).length;
      }
      return [
        strategy,
        { cases: cases.length, changedTop1, changedTopK, adjustedFeatures },
      ];
    }),
  );
}
function main() {
  const traceFile = process.argv[2];
  assert(
    traceFile,
    'Pass the stage_events.jsonl file from the fixture benchmark',
  );
  const trace = loadTrace(traceFile),
    independent = independentCases();
  console.log(
    JSON.stringify(
      {
        displayChecks: checkDisplayEvidence(),
        variants: { ...variants, ...currentVariants },
        gates,
        trace: {
          sha256: trace.sha256,
          executions: trace.executions,
          productionRanking: compareProductionRanking(trace.cases),
          ...study(trace.cases, false),
        },
        independent: {
          sha256: independent.sourceSha256,
          productionRanking: compareProductionRanking(independent.cases),
          ...study(independent.cases, true),
        },
      },
      null,
      2,
    ),
  );
}
main();
