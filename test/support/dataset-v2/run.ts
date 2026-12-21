import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  groupTaxonomy,
  CURRENT_TAXONOMY_VERSION,
} from '../../../src/bounded-contexts/recommendations/application/services/group-taxonomy';
import { clock, runFixture, type Event } from './harness';
import { runOffline } from './offline';
import { scenarios, type Oracle, type Scenario } from './scenarios';
import { runPilot } from './pilot';

const unresolvedBranches = [
  [
    'round',
    'Lock round/revision và thay đổi membership trong lúc đặt chỗ',
    'Cần driver PostgreSQL và round transaction',
  ],
  [
    'lifecycle',
    'Kết quả về muộn và chạy song song cùng key trên transaction thật',
    'Cần driver PostgreSQL và barrier tại adapter',
  ],
  [
    'feedback',
    'Impression/vote/đổi vote/chốt gắn đúng run',
    'Cần driver HTTP và persistence cho Meetups',
  ],
  [
    'places',
    'Timeout Places cùng deadline và tiếp tục qua nhiều vòng',
    'Đã có adapter fixture cho retry 503, 403 và JSON không hợp lệ',
  ],
  [
    'opening',
    'Ngoại lệ DST của timezone IANA và ngày lễ thay đổi lịch thực',
    'Fixture gốc dùng HCMC và có CURRENT/REGULAR, offset, IANA và period malformed',
  ],
] as const;

const [command, ...args] = process.argv.slice(2);
const out = resolve(args[0] ?? 'tmp/recommendation-dataset-v2');
const json = (value: unknown) => JSON.stringify(value, null, 2);
const write = (file: string, value: unknown) =>
  writeFileSync(join(out, file), json(value) + '\n');
const commit = () =>
  execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const checksum = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Active subset used by v2, verified against the base, E1 and diverse catalog migrations.
const activeTags = new Set([
  'food',
  'coffee',
  'movie',
  'mall',
  'park',
  'entertainment',
  'dessert',
  'bar',
  'sports',
  'live_music',
  'food_noodles',
  'food_hot_pot',
  'food_pizza',
  'food_sushi',
  'food_seafood',
  'food_vegetarian',
]);
const writeLines = (file: string, values: unknown[]) =>
  writeFileSync(
    join(out, file),
    values.map((value) => JSON.stringify(value)).join('\n') + '\n',
  );

function readPath(value: unknown, path: string) {
  return path
    .split('.')
    .reduce<unknown>(
      (current, key) =>
        current == null ? undefined : (current as Record<string, unknown>)[key],
      value,
    );
}

function evaluate(events: Event[], oracles: Oracle[]) {
  return oracles.map((oracle) => {
    const previous = oracle.afterStage
      ? events.find(({ stage }) => stage === oracle.afterStage)
      : undefined;
    const matched = events.filter(
      (event) =>
        event.stage === oracle.stage &&
        (!oracle.afterStage ||
          (previous && previous.sequence < event.sequence)) &&
        Object.entries(oracle.where ?? {}).every(([key, value]) =>
          isDeepStrictEqual(readPath(event.evidence, key), value),
        ),
    );
    const actual =
      oracle.count !== undefined
        ? matched.length
        : oracle.path
          ? readPath(matched[0]?.evidence, oracle.path)
          : undefined;
    const expected = oracle.count ?? oracle.equals;
    return {
      oracle,
      actual,
      expected,
      sequences: matched.map(({ sequence }) => sequence),
      pass: isDeepStrictEqual(actual, expected),
    };
  });
}

function validate() {
  const ids = new Set<string>();
  for (const scenario of scenarios) {
    assert(!ids.has(scenario.id), 'Duplicate scenario: ' + scenario.id);
    ids.add(scenario.id);
    assert(scenario.family && scenario.objective && scenario.oracleSource);
    if (scenario.experimental) {
      assert(!scenario.fixture && !scenario.checks);
      continue;
    }
    assert(
      scenario.fixture && scenario.checks?.length,
      'Missing fixture/oracle: ' + scenario.id,
    );
    const variants = [
      { id: 'baseline', fixture: scenario.fixture, checks: scenario.checks },
      ...(scenario.variants ?? []),
    ];
    assert.equal(
      new Set(variants.map(({ id }) => id)).size,
      variants.length,
      'Duplicate variant ID for ' + scenario.id,
    );
    for (const { fixture, checks } of variants) {
      assert(
        checks.length && !Object.hasOwn(fixture.filters ?? {}, 'categories'),
        'Missing oracle or legacy categories in v2',
      );
      for (const { tagCode } of fixture.tags?.flat() ?? []) {
        assert(
          activeTags.has(tagCode) && groupTaxonomy.tagRoots.has(tagCode),
          'Inactive or missing catalog tag: ' + tagCode,
        );
      }
    }
  }
  assert.equal(scenarios.filter(({ acceptance }) => acceptance).length, 16);
  assert.equal(scenarios.filter(({ experimental }) => experimental).length, 6);
}

function traceProblems(events: Event[]) {
  const issues: string[] = [];
  const occurrences = new Set<string>();
  const expected = new Set<string>();
  const decided = new Set<string>();
  const track = (
    rows: unknown,
    target: Set<string>,
    path = 'canonicalCandidateKey',
  ) => {
    for (const row of rows as object[]) {
      const key = String(readPath(row, path));
      target.add(key);
    }
  };
  for (const { stage, evidence } of events) {
    if (stage === 'places') {
      track(evidence.occurrences, occurrences, 'occurrenceId');
      track(evidence.occurrences, expected);
    }
    if (stage === 'retrieval-cap') {
      for (const key of evidence.discarded as string[]) decided.add(key);
    }
    if (stage === 'filter') {
      track(readPath(evidence, 'residualOutcome.eligible'), decided);
      track(
        readPath(evidence, 'residualOutcome.filtered'),
        decided,
        'candidate.canonicalCandidateKey',
      );
      for (const candidate of evidence.invalidOccurrences as Array<{
        provider: string;
        providerPlaceId: string;
      }>)
        decided.add(candidate.provider + ':' + candidate.providerPlaceId);
    }
    if (stage === 'routes-request' || stage === 'ranking') {
      const used = new Set<string>();
      track(
        stage === 'ranking'
          ? evidence.features
          : readPath(evidence, 'batch.destinations'),
        used,
      );
      for (const key of used)
        if (!expected.has(key) || !decided.has(key))
          issues.push(stage + ': unlinked candidate ' + key);
    }
    if (stage === 'routes-outcome') {
      const paired = new Set<string>();
      for (const row of readPath(evidence, 'outcome.candidates') as Array<{
        canonicalCandidateKey: string;
        routes: Array<{ participantId: string }>;
      }>) {
        for (const { participantId } of row.routes) {
          const key = row.canonicalCandidateKey + ':' + participantId;
          if (paired.has(key))
            issues.push('Duplicate final route pair: ' + key);
          paired.add(key);
        }
      }
    }
  }
  const latest = events.at(-1);
  if (latest?.stage !== 'finish') issues.push('Missing execution finish');
  if (occurrences.size && latest?.evidence.failure === null) {
    for (const key of expected)
      if (!decided.has(key))
        issues.push('Occurrence has no filter or cap decision: ' + key);
  }
  return issues;
}

type Execution = Awaited<ReturnType<typeof execute>>;
async function execute(scenario: Scenario) {
  const executionId = scenario.id + ':' + (scenario.variantId ?? 'baseline');
  const result = await runFixture(scenario.fixture!);
  const checks = evaluate(result.events, scenario.checks!);
  const issues = traceProblems(result.events);
  checks.push({
    oracle: { stage: 'trace-integrity', equals: [] },
    expected: [],
    actual: issues,
    sequences: [],
    pass: issues.length === 0,
  });
  const assertionRows = checks.map((check, index) => ({
    ...check,
    executionId,
    scenarioId: scenario.id,
    assertionId: executionId + ':' + (index + 1),
  }));
  const events = result.events.map((event) => ({
    ...event,
    executionId,
    scenarioId: scenario.id,
    familyId: scenario.family,
    variantId: scenario.variantId ?? 'baseline',
    runId: result.run?.id ?? null,
  }));
  return {
    executionId,
    events,
    assertionRows,
    pass: checks.every(({ pass }) => pass),
    scenarioId: scenario.id,
  };
}

function normalize(execution: Execution) {
  const ids = new Map<string, number>();
  const value = JSON.stringify(execution);
  // Stable fixture IDs have a different version/variant prefix; runtime UUIDs are v4.
  return value.replace(
    /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g,
    (id) => {
      if (!ids.has(id)) ids.set(id, ids.size);
      return 'uuid-' + ids.get(id);
    },
  );
}

function mutationChecks(executions: Execution[]) {
  const target = executions.find(
    ({ scenarioId }) => scenarioId === 'search-reuse-after-expansion',
  );
  if (!target?.pass) return [];
  const scenario = scenarios.find(({ id }) => id === target.scenarioId)!;
  const eta = scenario.checks!.find(
    ({ stage, path }) =>
      stage === 'ranking' && path === 'features.0.etaSeconds',
  )!;
  const filter = scenario.checks!.find(
    ({ stage, where }) => stage === 'filter' && where?.radiusMeters === 2000,
  )!;
  const altered = target.events.filter(
    ({ stage, evidence }) =>
      stage !== 'filter' || evidence.radiusMeters !== 2000,
  );
  return [
    {
      mutation: 'ETA',
      detected: !evaluate(target.events, [{ ...eta, equals: 999 }])[0].pass,
    },
    {
      mutation: 'filter',
      detected: !evaluate(target.events, [
        { ...filter, equals: 'CATEGORY_MISMATCH' },
      ])[0].pass,
    },
    {
      mutation: 'missing-trace',
      detected: !evaluate(altered, [filter])[0].pass,
    },
  ];
}

const csv = (rows: unknown[][]) =>
  rows
    .map((row) =>
      row
        .map((value) => '"' + String(value ?? '').replaceAll('"', '""') + '"')
        .join(','),
    )
    .join('\n') + '\n';

function emitTables(events: Execution['events']) {
  const kinds = {
    provider_attempts: [
      'provider-attempt',
      'places',
      'routes-request',
      'routes-error',
      'weather-request',
      'weather-batch',
    ],
    candidate_decisions: ['filter'],
    route_elements: ['routes'],
    member_features: ['ranking'],
    rankings: ['ranking'],
    shadow_results: ['shadow'],
  };
  for (const [table, stages] of Object.entries(kinds)) {
    const rows = events
      .filter(({ stage }) => stages.includes(stage))
      .flatMap((event) => {
        const { evidence, ...link } = event;
        if (table === 'member_features')
          return (evidence.features as object[]).map((data) => ({
            ...link,
            data,
          }));
        if (table === 'rankings')
          return (evidence.ranking as object[]).map((data) => ({
            ...link,
            data,
          }));
        if (table === 'route_elements')
          return ['features', 'failures'].flatMap((key) =>
            (evidence[key] as object[]).map((data) => ({
              ...link,
              attempt: evidence.attempt,
              routingPreference: evidence.routingPreference,
              kind: key,
              data,
            })),
          );
        if (table === 'candidate_decisions') {
          const outcomes = [
            ['residualOutcome', 'eligible'],
            ['residualOutcome', 'filtered'],
            ['openingPolicy', 'candidates'],
            ['openingPolicy', 'filtered'],
            ['weatherPolicy', 'candidates'],
            ['weatherPolicy', 'filtered'],
          ];
          return outcomes.flatMap(([step, result]) =>
            (readPath(evidence, step + '.' + result) as object[]).map(
              (data) => ({
                ...link,
                radiusMeters: evidence.radiusMeters,
                step,
                result,
                data,
              }),
            ),
          );
        }
        return [{ ...link, data: evidence }];
      });
    writeLines(table + '.jsonl', rows);
  }
}

async function benchmark(acceptanceOnly: boolean, verify: boolean) {
  validate();
  const selected = scenarios.filter(
    (item) => !acceptanceOnly || item.acceptance,
  );
  const variants = selected
    .filter(({ experimental }) => !experimental)
    .flatMap((scenario) => [
      scenario,
      ...(scenario.variants ?? []).map((variant) => ({
        ...scenario,
        variantId: variant.id,
        fixture: variant.fixture,
        checks: variant.checks,
      })),
    ]);
  const executions: Execution[] = [];
  for (const item of variants) executions.push(await execute(item));
  const events = executions.flatMap((e) => e.events);
  const assertions = executions.flatMap((e) => e.assertionRows);
  const results = new Map(
    selected.map(({ id }) => [
      id,
      executions.filter((e) => e.scenarioId === id),
    ]),
  );
  const mutations = mutationChecks(executions);
  const failures = assertions.filter(({ pass }) => !pass);
  const weatherPair = results.get('weather-off');
  const elements = (id: string) =>
    weatherPair
      ?.find(({ executionId }) => executionId === id)
      ?.events.find(({ stage }) => stage === 'finish')?.evidence.calls as
      { elements: number } | undefined;
  const offElements = elements('weather-off:baseline')?.elements;
  const filteredElements = elements('weather-off:filter')?.elements;
  const reproducibility = [];
  if (verify) {
    for (const [index, execution] of executions.entries()) {
      const again = await execute(variants[index]);
      reproducibility.push({
        executionId: execution.executionId,
        pass: normalize(execution) === normalize(again),
      });
    }
  }
  const report = {
    mode: 'mock',
    designItems: selected.length,
    experimental: selected.filter((item) => item.experimental).length,
    scenariosExecuted:
      selected.length -
      selected.filter(({ experimental }) => experimental).length,
    variantsExecuted: variants.length,
    executions: executions.length,
    passed: executions.filter(({ pass }) => pass).length,
    failed: executions
      .filter(({ pass }) => !pass)
      .map(({ executionId }) => executionId),
    assertions: {
      total: assertions.length,
      passed: assertions.length - failures.length,
    },
    mutations,
    reproducibility: verify
      ? {
          checked: reproducibility.length,
          mismatches: reproducibility.filter(({ pass }) => !pass),
        }
      : null,
    pendingBranchFamilies: unresolvedBranches.length,
    weatherComparison:
      offElements === undefined || filteredElements === undefined
        ? null
        : {
            offElements,
            filteredElements,
            avoidedElements: offElements - filteredElements,
          },
    scope:
      'Application use cases with synthetic ports and in-memory persistence. Assertion coverage is limited to the listed branches.',
  };
  write(
    'scenarios-v2.json',
    selected.map(({ experimental, ...item }) => ({
      ...item,
      experimental: Boolean(experimental),
      status: experimental
        ? 'not_run'
        : results.get(item.id)!.every(({ pass }) => pass)
          ? 'passed'
          : 'failed',
    })),
  );
  write('manifest.json', {
    schemaVersion: 1,
    commit: commit(),
    fixtureSha256: checksum(selected),
    taxonomy: CURRENT_TAXONOMY_VERSION,
    catalogMigrations: [
      '1760000002000',
      '1792350000000',
      '1792370000000',
      '1792380000000',
    ],
    clock,
    timezone: 'Asia/Ho_Chi_Minh',
    units: { distance: 'm', duration: 's', precipitation: 'mm' },
    seedPolicy:
      'Backend deterministic payload hash; effective seeds and configs appear in stage_events.',
  });
  writeLines('stage_events.jsonl', events);
  writeLines('assertions.jsonl', assertions);
  emitTables(events);
  writeFileSync(
    join(out, 'coverage-matrix.csv'),
    csv([
      [
        'scenario',
        'family',
        'objective',
        'oracle_source',
        'stage',
        'assertion',
        'status',
      ],
      ...selected.flatMap((item) =>
        item.experimental
          ? [
              [
                item.id,
                item.family,
                item.objective,
                item.oracleSource,
                'E5',
                '',
                'not_run',
              ],
            ]
          : results
              .get(item.id)!
              .flatMap(({ assertionRows }) => assertionRows)
              .map((row) => [
                item.id,
                item.family,
                item.objective,
                item.oracleSource,
                row.oracle.stage,
                row.assertionId,
                row.pass ? 'passed' : 'failed',
              ]),
      ),
    ]),
  );
  writeFileSync(
    join(out, 'coverage-gaps.csv'),
    csv([
      ['family', 'decision', 'reason', 'status'],
      ...unresolvedBranches.map((gap) => [...gap, 'not_run']),
    ]),
  );
  writeFileSync(
    join(out, 'taxonomy-crosswalk.csv'),
    csv([
      [
        'preference_tag',
        'planned_type',
        'primary_type',
        'secondary_types',
        'expected_root',
        'source',
      ],
      [
        'food_noodles',
        'restaurant',
        'noodle_shop',
        'noodle_shop',
        'food',
        'synthetic classifier fixture',
      ],
      [
        'coffee',
        'cafe',
        'cafe',
        'cafe|park',
        'coffee',
        'synthetic primary wins',
      ],
      [
        'coffee',
        'cafe',
        'unmapped',
        'cafe|coffee_shop',
        'coffee',
        'synthetic secondary fallback',
      ],
      ['coffee', 'cafe', 'unmapped', 'cafe|park', '', 'synthetic ambiguous'],
      ['coffee', 'cafe', 'unmapped', 'unmapped', '', 'synthetic no evidence'],
    ]),
  );
  write('mock-report.json', report);
  console.log(json(report));
  if (failures.length) console.error(json(failures));
  if (
    failures.length ||
    mutations.length !== 3 ||
    mutations.some(({ detected }) => !detected) ||
    reproducibility.some(({ pass }) => !pass)
  )
    process.exitCode = 1;
}

async function main() {
  if (command === 'inspect') {
    const [directory, executionId, candidateKey] = args;
    assert(
      directory && executionId && candidateKey,
      'inspect <output> <execution_id> <canonical_key>',
    );
    const events: Execution['events'] = readFileSync(
      join(directory, 'stage_events.jsonl'),
      'utf8',
    )
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    const execution = events.filter(
      (event) => event.executionId === executionId,
    );
    const history = execution.filter(
      (event) =>
        ['start', 'planner', 'radius', 'finish', 'read'].includes(
          event.stage,
        ) || JSON.stringify(event.evidence).includes('"' + candidateKey + '"'),
    );
    assert(
      history.some(({ stage }) => stage === 'places'),
      'Candidate occurrence not found in execution',
    );
    const read = execution.find(({ stage }) => stage === 'read')?.evidence.read;
    const persisted = execution.find(({ stage }) => stage === 'store-complete')
      ?.evidence.fullRank as
      Array<{ canonicalCandidateKey: string; rank: number }> | undefined;
    const displayed = (
      readPath(read, 'results') as
        Array<{ canonicalCandidateKey: string }> | undefined
    )?.some((result) => result.canonicalCandidateKey === candidateKey);
    console.log(
      json({
        executionId,
        candidateKey,
        persistedRank:
          persisted?.find((row) => row.canonicalCandidateKey === candidateKey)
            ?.rank ?? null,
        displayed: displayed ?? null,
        contextStatus: readPath(read, 'contextStatus') ?? null,
        failure: execution.at(-1)?.evidence.failure ?? null,
        history,
      }),
    );
    return;
  }
  mkdirSync(out, { recursive: true });
  if (command === 'mock' || command === 'acceptance')
    return benchmark(command === 'acceptance', args.includes('--verify'));
  if (command === 'offline') {
    const { snapshots, results, report } = runOffline();
    writeLines('offline-inputs.jsonl', snapshots);
    writeLines('offline-rankings.jsonl', results);
    write('offline-report.json', { commit: commit(), ...report });
    console.log(json(report));
    return;
  }
  if (command === 'pilot') {
    const report = await runPilot(
      args[1],
      args.includes('--smoke')
        ? 'smoke'
        : args.includes('--remaining')
          ? 'remaining'
          : 'all',
    );
    write('pilot-report.json', { commit: commit(), ...report });
    console.log(json(report));
    return;
  }
  throw new Error('Commands: acceptance | mock | offline | pilot | inspect');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
