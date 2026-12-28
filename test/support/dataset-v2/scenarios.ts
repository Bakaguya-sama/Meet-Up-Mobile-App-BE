import { makePlace, center, tag, type Fixture } from './harness';
import type { PlaceCandidate } from '../../../src/bounded-contexts/recommendations/application/ports/place-search.port';

export interface Oracle {
  stage: string;
  where?: Record<string, unknown>;
  path?: string;
  equals?: unknown;
  count?: number;
  afterStage?: string;
}

export interface Scenario {
  id: string;
  family: string;
  objective: string;
  oracleSource: 'contract' | 'hand-calculation' | 'roadmap';
  acceptance?: boolean;
  fixture?: Fixture;
  checks?: Oracle[];
  experimental?: true;
  experiment?: { setup: string; expected: string };
  variantId?: string;
  variants?: Array<{ id: string; fixture: Fixture; checks: Oracle[] }>;
}

const success: Oracle = { stage: 'finish', path: 'failure', equals: null };
const code = (equals: string): Oracle => ({
  stage: 'finish',
  path: 'failure',
  equals,
});
const count = (stage: string, value: number): Oracle => ({
  stage,
  count: value,
});
const check = (
  stage: string,
  path: string,
  equals: unknown,
  where?: Oracle['where'],
): Oracle => ({ stage, path, equals, where });
const park = makePlace('a-park', 'park');
const mall = makePlace('b-mall', 'shopping_mall');
const coffee = makePlace('c-coffee');
const weatherGroup: Fixture = {
  tags: [[tag('park'), tag('mall'), tag('coffee')]],
  places: { park: [park], shopping_mall: [mall], cafe: [coffee] },
  config: { providerCallBudget: 3 },
};
const parkOnly = { tags: [[tag('park')]], places: { park: [park] } };
const classification = [
  { ...makePlace('a-primary', 'cafe'), categories: ['cafe', 'park'] },
  {
    ...makePlace('b-secondary', 'unmapped'),
    categories: ['cafe', 'coffee_shop'],
  },
  { ...makePlace('c-ambiguous', 'unmapped'), categories: ['cafe', 'park'] },
  makePlace('d-unknown', 'unmapped'),
];
const throughMidnight = {
  ...makePlace('a-overnight'),
  utcOffsetMinutes: 420,
  regularOpeningHours: {
    source: 'REGULAR' as const,
    periods: [
      {
        open: { day: 5, hour: 20, minute: 0 },
        close: { day: 6, hour: 2, minute: 0 },
      },
    ],
  },
};
const closedAtMeeting = {
  ...makePlace('b-closed'),
  utcOffsetMinutes: 420,
  regularOpeningHours: {
    source: 'REGULAR' as const,
    periods: [
      {
        open: { day: 5, hour: 18, minute: 0 },
        close: { day: 5, hour: 23, minute: 0 },
      },
    ],
  },
};
const placeKey = (id: string) => 'google-places:' + id;
const shown = (id: string) =>
  check('read', 'read.results.0.canonicalCandidateKey', placeKey(id));
const adaptiveChecks = [
  count('places', 1),
  check('radius', 'radiusMeters', 3000, { index: 1 }),
  check('filter', 'residualOutcome.filtered.0.reason', 'OUTSIDE_RADIUS', {
    radiusMeters: 2000,
  }),
  check('filter', 'eligible.0.canonicalCandidateKey', placeKey('a'), {
    radiusMeters: 3000,
  }),
  check('ranking', 'features.0.etaSeconds', 300),
  shown('a'),
];

function scenario(
  id: string,
  family: string,
  objective: string,
  fixture: Fixture,
  checks: Oracle[],
  acceptance = false,
): Scenario {
  return {
    id,
    family,
    objective,
    oracleSource: 'contract',
    fixture,
    checks,
    acceptance,
  };
}
function accepted(
  id: string,
  family: string,
  objective: string,
  fixture: Fixture,
  checks: Oracle[],
) {
  return scenario(id, family, objective, fixture, checks, true);
}

export const scenarios: Scenario[] = [
  accepted(
    'planner-no-location',
    'planner',
    'Dừng trước provider khi chỉ còn một vị trí',
    { missingLocations: 1 },
    [
      code('INSUFFICIENT_VALID_MEMBERS'),
      check('finish', 'calls', {
        places: 0,
        routes: 0,
        weather: 0,
        elements: 0,
      }),
    ],
  ),
  accepted(
    'planner-subtype-cap',
    'planner',
    'Giữ root, bỏ subtype khi quota chỉ đủ một query',
    {
      tags: [[tag('food_noodles')]],
      places: { restaurant: [makePlace('a', 'noodle_shop')] },
    },
    [
      success,
      check('planner', 'groupPlan.groups', ['food']),
      check('planner', 'groupPlan.jobs.0.includedType', 'restaurant'),
      check('planner', 'groupPlan.omittedBranches', 5),
      check('filter', 'eligible.0.normalizedTags', ['food', 'food_noodles']),
    ],
  ),
  accepted(
    'search-reuse-after-expansion',
    'search',
    'Xét lại A từ dữ liệu vòng 2 km mà không gọi Places lần hai',
    {
      policy: 'average-adaptive',
      splitOrigins: true,
      places: { cafe: [makePlace('a', 'cafe', center.latitude + 0.0207)] },
    },
    [success, ...adaptiveChecks],
  ),
  accepted(
    'taxonomy-primary-and-ambiguity',
    'search',
    'Primary thắng, fallback secondary, loại đa root và toàn lạ',
    { places: { cafe: classification } },
    [
      success,
      check('filter', 'eligible.0.normalizedTags', ['coffee']),
      check('filter', 'eligible.1.normalizedTags', ['coffee']),
      check('filter', 'residualOutcome.filtered.0.reason', 'CATEGORY_MISMATCH'),
      check('filter', 'residualOutcome.filtered.1.reason', 'CATEGORY_MISMATCH'),
    ],
  ),
  accepted(
    'opening-midnight',
    'opening',
    'Phân biệt lịch qua đêm với nơi đóng trước giờ hẹn',
    {
      filters: { openingFilter: 'OPEN_AT_SCHEDULED_TIME' },
      places: { cafe: [throughMidnight, closedAtMeeting] },
    },
    [
      success,
      check(
        'filter',
        'openingPolicy.filtered.0.candidate.canonicalCandidateKey',
        placeKey('b-closed'),
      ),
      shown('a-overnight'),
    ],
  ),
  accepted(
    'weather-at-threshold',
    'weather',
    'Lọc park đúng ngưỡng trước Routes, giữ mall và coffee',
    { ...weatherGroup, rain: 40, filters: { weatherPolicy: 'FILTER_OUTDOOR' } },
    [
      success,
      count('weather-request', 1),
      check(
        'filter',
        'weatherPolicy.filtered.0.candidate.canonicalCandidateKey',
        placeKey('a-park'),
      ),
      check('finish', 'calls.elements', 4),
    ],
  ),
  accepted(
    'weather-warning-after-ranking',
    'weather',
    'WARN_ONLY chỉ hỏi ngoài trời sau ranking',
    { ...weatherGroup, topK: 3, filters: { weatherPolicy: 'WARN_ONLY' } },
    [
      success,
      count('weather-request', 0),
      { stage: 'weather-batch', count: 1, afterStage: 'ranking' },
      check('finish', 'calls.elements', 6),
    ],
  ),
  accepted(
    'weather-relax',
    'weather',
    'Giữ lại công viên khi cả tập bị lọc',
    { ...parkOnly, filters: { weatherPolicy: 'FILTER_OUTDOOR' } },
    [
      success,
      check('filter', 'weatherPolicy.warnings', ['WEATHER_FILTER_RELAXED']),
      check('filter', 'weatherPolicy.effectivePolicy', 'WARN_ONLY'),
      shown('a-park'),
    ],
  ),
  accepted(
    'routes-aware-second-batch-fails',
    'routes',
    'Loại ETA aware cả ở batch thành công trước fallback',
    { mixed: true, routing: 'TRAFFIC_AWARE', awareFailure: true },
    [
      success,
      count('routes-request', 4),
      count('routes-error', 1),
      check('ranking', 'routingPreference', 'TRAFFIC_UNAWARE'),
      check('ranking', 'features.0.etaSeconds', 300),
      check('ranking', 'features.1.etaSeconds', 300),
    ],
  ),
  accepted(
    'routes-large-split',
    'routes',
    'Tách ma trận 26 × 25 và ghép đủ 650 cặp',
    {
      members: 26,
      places: {
        cafe: Array.from({ length: 25 }, (_, index) =>
          makePlace('p' + String(index).padStart(2, '0')),
        ),
      },
    },
    [
      success,
      count('routes-request', 2),
      check('finish', 'calls.elements', 650),
      check('ranking', 'features.length', 650),
    ],
  ),
  accepted(
    'routes-unreachable',
    'routes',
    'Không xếp hạng địa điểm thiếu tuyến của một người',
    { routeFailure: 'no-route' },
    [code('NO_ROUTABLE_CANDIDATES'), count('ranking', 0)],
  ),
  accepted(
    'ranking-tie',
    'ranking',
    'Tie-break tái lập và full rank lớn hơn K',
    { topK: 1, places: { cafe: [makePlace('b'), makePlace('a')] } },
    [
      success,
      check('ranking', 'ranking.0.canonicalCandidateKey', placeKey('a')),
      check('store-complete', 'fullRank.length', 2),
      check('read', 'read.results.length', 1),
    ],
  ),
  accepted(
    'ranking-shadow',
    'ranking',
    'Shadow có dữ liệu trong khi top chính vẫn là fair-pareto',
    { shadow: true, places: { cafe: [makePlace('a'), makePlace('b')] } },
    [
      success,
      count('shadow', 1),
      check('ranking', 'ranking.0.canonicalCandidateKey', placeKey('a')),
      shown('a'),
    ],
  ),
  accepted(
    'run-replay',
    'lifecycle',
    'Replay xếp hạng lại mà không gọi provider',
    { action: 'replay' },
    [
      success,
      check('replay', 'replayConsistent', true),
      check('replay', 'providerCalls', 0),
      count('places', 1),
    ],
  ),
  accepted(
    'run-stale',
    'lifecycle',
    'Đổi giờ làm run đã lưu stale',
    { action: 'stale' },
    [success, check('read', 'read.contextStatus', 'STALE_CONTEXT')],
  ),
  scenario(
    'planner-no-schedule',
    'planner',
    'Thiếu giờ hẹn dừng trước provider',
    { noSchedule: true },
    [
      code('MEETUP_SCHEDULE_REQUIRED'),
      check('finish', 'calls', {
        places: 0,
        routes: 0,
        weather: 0,
        elements: 0,
      }),
    ],
  ),
  scenario(
    'planner-avoid-fallback',
    'planner',
    'Avoid không bỏ phiếu chọn nhóm; kế hoạch dùng root mặc định',
    {
      tags: [[tag('park', 'avoid')]],
      config: { providerCallBudget: 2 },
      places: { restaurant: [makePlace('a', 'restaurant')], cafe: [] },
    },
    [
      success,
      check('planner', 'groupPlan.fallback', true),
      check('planner', 'groupPlan.groups', ['food', 'coffee']),
    ],
  ),
  scenario(
    'search-deduplicates-pages',
    'search',
    'Gộp hai occurrence cùng ID qua phân trang',
    {
      tags: [[tag('movie')]],
      config: { providerCallBudget: 2 },
      pages: {
        'movie_theater:2000:first': {
          candidates: [makePlace('a', 'movie_theater')],
          nextPageToken: 'next',
        },
        'movie_theater:2000:next': {
          candidates: [makePlace('a', 'movie_theater')],
        },
      },
    },
    [success, count('places', 2), check('ranking', 'ranking.length', 1)],
  ),
  scenario(
    'run-idempotent',
    'lifecycle',
    'Cùng key trả cùng run mà không gọi lại Places',
    { action: 'retry' },
    [
      success,
      count('places', 1),
      count('store-create', 1),
      check('retry', 'sameRun', true),
    ],
  ),
  scenario(
    'run-write-failure',
    'lifecycle',
    'Lỗi ghi completion tạo trạng thái thất bại, không trả kết quả',
    { failWrite: true },
    [
      code('PLACE_SEARCH_UNAVAILABLE'),
      count('store-fail', 1),
      count('read', 0),
    ],
  ),
  scenario(
    'run-write-failure-retry',
    'lifecycle',
    'Cùng key đọc lỗi đã lưu sau lỗi ghi, không gọi provider lần hai',
    { failWrite: true, action: 'retry-after-failure' },
    [
      code('PLACE_SEARCH_UNAVAILABLE'),
      check('failure-retry', 'code', 'PLACE_SEARCH_UNAVAILABLE'),
      count('places', 1),
    ],
  ),
  scenario(
    'run-in-flight-retry',
    'lifecycle',
    'Chặn chạy thêm provider khi retry trong lúc Routes đang chờ',
    { action: 'in-flight' },
    [
      success,
      check('in-flight-retry', 'code', 'RECOMMENDATION_RUN_IN_PROGRESS'),
      count('routes-request', 1),
    ],
  ),
  scenario(
    'run-late',
    'lifecycle',
    'Kết quả tới sau khi đổi giờ được đọc với trạng thái stale',
    { action: 'late' },
    [
      success,
      count('schedule-changed', 1),
      check('read', 'read.contextStatus', 'STALE_CONTEXT'),
    ],
  ),
];

scenarios.push(
  scenario(
    'weather-prefilter-partial-timeout',
    'weather',
    'Một phần forecast timeout, vẫn lọc ứng viên có bằng chứng mưa và giữ ứng viên thiếu dữ liệu',
    {
      ...parkOnly,
      topK: 2,
      rain: 80,
      weatherTimeoutLatitudes: [center.latitude],
      filters: { weatherPolicy: 'FILTER_OUTDOOR' },
      places: {
        park: [
          makePlace('a', 'park'),
          makePlace('b', 'park', center.latitude + 0.001),
        ],
      },
    },
    [
      success,
      count('weather-request', 2),
      count('weather', 1),
      check(
        'filter',
        'weatherPolicy.filtered.0.candidate.canonicalCandidateKey',
        placeKey('b'),
      ),
      check('filter', 'weatherPolicy.warnings', ['WEATHER_DATA_UNAVAILABLE']),
      check('finish', 'calls.elements', 2),
      shown('a'),
    ],
  ),
  scenario(
    'weather-warn-batch-timeout',
    'weather',
    'WARN_ONLY timeout sau ranking giữ kết quả hiển thị và ghi cảnh báo thiếu dữ liệu',
    {
      ...parkOnly,
      topK: 1,
      weatherError: true,
      filters: { weatherPolicy: 'WARN_ONLY' },
    },
    [
      success,
      { stage: 'weather-batch', count: 1, afterStage: 'ranking' },
      count('weather-batch-result', 0),
      check('read', 'read.warnings', ['WEATHER_DATA_UNAVAILABLE']),
      shown('a-park'),
    ],
  ),
  scenario(
    'routes-adaptive-fallback-cache',
    'routes',
    'Thất bại aware ở vòng đầu, nới bán kính rồi dùng cache unaware và chỉ gọi thêm đích mới',
    {
      mixed: true,
      policy: 'average-adaptive',
      routing: 'TRAFFIC_AWARE',
      awareFailure: true,
      unreachableAtOriginalLocation: placeKey('a'),
      config: { providerCallBudget: 2 },
      pages: {
        'cafe:2000:first': { candidates: [makePlace('a')] },
        'cafe:3000:first': {
          candidates: [
            makePlace('a'),
            makePlace('b', 'cafe', center.latitude + 0.0207),
          ],
        },
      },
    },
    [
      success,
      count('radius', 2),
      count('routes-request', 6),
      count('routes-error', 1),
      check(
        'routes-request',
        'batch.destinations.0.canonicalCandidateKey',
        placeKey('b'),
        { attempt: 5 },
      ),
      check(
        'routes-request',
        'batch.destinations.0.canonicalCandidateKey',
        placeKey('b'),
        { attempt: 6 },
      ),
      check('provider-accounting', 'trafficFallbacks', 1),
      check('ranking', 'routingPreference', 'TRAFFIC_UNAWARE'),
      check('ranking', 'features.0.etaSeconds', 300),
      check('ranking', 'features.1.etaSeconds', 300),
      shown('b'),
    ],
  ),
);

for (const [index, [objective, setup, expected]] of [
  [
    'Suy giờ xuất phát',
    'Hẹn lúc 19:00+07:00, ETA lượt đầu 1.800 giây, làm tròn bucket 5 phút.',
    'Request lượt hai mang departureTime 18:30+07:00 quy đổi UTC; baseline vẫn không gửi trường này.',
  ],
  [
    'Ghép index theo bucket',
    'Cùng đích với các origin DRIVE/TWO_WHEELER có giờ khởi hành thuộc hai bucket; trả HTTP đảo thứ tự.',
    'Mỗi ETA lượt hai nối đúng member/đích từ index cục bộ; ghi bucket/mode gửi thực tế.',
  ],
  [
    'Khởi hành đã qua',
    'Đồng hồ 18:45+07:00, hẹn 19:00+07:00 và ETA lượt đầu 1.800 giây.',
    'Không gửi 18:30+07:00 trong quá khứ; ghi lý do và kết quả theo policy xử lý đã chốt cho E5.',
  ],
  [
    'Budget hai lượt',
    'Ma trận lượt một dùng hết ngân sách trừ một phần tử; batch lượt hai cần hai phần tử.',
    'Dừng trước dispatch lượt hai, tính cả phần tử dư và giữ kết quả baseline.',
  ],
  [
    'Fallback toàn lượt',
    'Ma trận dự báo trả một cặp thiếu sau một batch thành công.',
    'Giữ bộ ETA lượt đầu nhất quán cho cả nhóm; không trộn ETA dự báo thành công vào rank baseline.',
  ],
  [
    'Đánh đổi shortlist',
    'Hai đích có thứ tự ETA đảo giữa hai lượt, đích tốt nhất lượt hai nằm ngoài shortlist.',
    'Ghi thay đổi top-K, thành viên đi lâu nhất, chênh lệch elements và đích đã bỏ. Chỉ tính sai số nếu có chuyến quan sát.',
  ],
].entries()) {
  scenarios.push({
    id: 'e5-' + (index + 1),
    family: 'E5',
    objective,
    oracleSource: 'roadmap',
    experimental: true,
    acceptance: index === 0,
    experiment: { setup, expected },
  });
}

for (const [probability, mm, remove] of [
  [39, 2, false],
  [41, 2, true],
  [1, 5, true],
] as const) {
  scenarios.push(
    scenario(
      'weather-' + probability + '-' + mm,
      'weather',
      'Biên severity và lượng mưa',
      {
        ...weatherGroup,
        rain: probability,
        rainMm: mm,
        filters: { weatherPolicy: 'FILTER_OUTDOOR' },
      },
      [
        success,
        check('filter', 'weatherPolicy.filtered.length', Number(remove)),
        check('finish', 'calls.elements', remove ? 4 : 6),
      ],
    ),
  );
}
for (const [id, input] of Object.entries({
  timeout: { weatherError: true },
  missing: { forecastUnavailable: true },
})) {
  scenarios.push(
    scenario(
      'weather-' + id,
      'weather',
      'Giữ park nếu không có bằng chứng mưa khả dụng',
      { ...parkOnly, ...input, filters: { weatherPolicy: 'FILTER_OUTDOOR' } },
      [
        success,
        check('filter', 'weatherPolicy.filtered.length', 0),
        check('filter', 'weatherPolicy.warnings', ['WEATHER_DATA_UNAVAILABLE']),
      ],
    ),
  );
}
const weatherComparison = scenario(
  'weather-off',
  'weather',
  'Đối chiếu OFF với lọc trên cùng bộ park/mall/coffee',
  { ...weatherGroup, topK: 3, filters: { weatherPolicy: 'OFF' } },
  [
    success,
    count('weather-request', 0),
    count('weather-batch', 0),
    check('finish', 'calls.elements', 6),
  ],
);
weatherComparison.variants = [
  {
    id: 'filter',
    fixture: {
      ...weatherGroup,
      topK: 3,
      filters: { weatherPolicy: 'FILTER_OUTDOOR' },
    },
    checks: [
      success,
      count('weather-request', 1),
      check('finish', 'calls.elements', 4),
    ],
  },
];
scenarios.push(weatherComparison);

for (const [root, type] of [
  ['coffee', 'cafe'],
  ['food', 'restaurant'],
  ['movie', 'movie_theater'],
  ['park', 'park'],
  ['mall', 'shopping_mall'],
] as const) {
  for (const [policy, delta, radius, expected] of [
    ['medoid-fixed', 0.008, 1000, true],
    ['average-fixed', 0.012, 1000, false],
    ['average-adaptive', 0.012, 1000, true],
  ] as const) {
    scenarios.push(
      scenario(
        'radius-' + root + '-' + policy,
        'search',
        'Giữ hoặc xét lại theo khoảng cách và policy',
        {
          tags: [[tag(root)]],
          policy,
          filters: { radiusMeters: radius },
          places: { [type]: [makePlace('a', type, center.latitude + delta)] },
        },
        expected
          ? [success, shown('a')]
          : [code('NO_ELIGIBLE_CANDIDATES'), count('routes-request', 0)],
      ),
    );
  }
}
for (const [members, destinations] of [
  [2, 1],
  [11, 15],
  [20, 30],
  [21, 30],
  [25, 25],
  [26, 25],
] as const) {
  for (const mixed of [false, true]) {
    scenarios.push(
      scenario(
        'matrix-' +
          members +
          '-' +
          destinations +
          '-' +
          (mixed ? 'mixed' : 'drive'),
        'routes',
        'Ma trận đầy đủ theo mode và kích thước nhóm',
        {
          members,
          mixed,
          places: {
            cafe: Array.from({ length: destinations }, (_, index) =>
              makePlace('d' + index),
            ),
          },
        },
        [
          success,
          check('finish', 'calls.elements', members * destinations),
          check('ranking', 'features.length', members * destinations),
        ],
      ),
    );
  }
}

const allRoots = [
  ['food', 'restaurant'],
  ['coffee', 'cafe'],
  ['movie', 'movie_theater'],
  ['mall', 'shopping_mall'],
  ['park', 'park'],
  ['entertainment', 'amusement_center'],
  ['dessert', 'dessert_shop'],
  ['bar', 'bar'],
  ['sports', 'sports_complex'],
  ['live_music', 'live_music_venue'],
] as const;

for (const [root, type] of allRoots) {
  scenarios.push(
    scenario(
      'planner-support-' + root,
      'planner',
      'Hai người ủng hộ root thắng một người ưu tiên root khác',
      {
        members: 3,
        tags: [
          [tag(root, 'normal')],
          [tag(root, 'normal')],
          [tag(root === 'park' ? 'coffee' : 'park')],
        ],
        places: { [type]: [makePlace('a', type)] },
      },
      [
        success,
        check('planner', 'groupPlan.groups', [root]),
        check('planner', 'groupPlan.omittedGroups', 1),
      ],
    ),
    scenario(
      'taxonomy-permanently-closed-' + root,
      'search',
      'Địa điểm đúng nhóm nhưng đã đóng vĩnh viễn',
      {
        tags: [[tag(root)]],
        places: {
          [type]: [
            { ...makePlace('a', type), businessStatus: 'CLOSED_PERMANENTLY' },
          ],
        },
      },
      [
        code('NO_ELIGIBLE_CANDIDATES'),
        check(
          'filter',
          'residualOutcome.filtered.0.reason',
          'CLOSED_PERMANENTLY',
        ),
        count('routes-request', 0),
      ],
    ),
    scenario(
      'taxonomy-mismatch-' + root,
      'search',
      'Ứng viên có evidence thuộc root khác với root yêu cầu',
      {
        tags: [[tag(root)]],
        places: {
          [type]: [makePlace('a', root === 'coffee' ? 'park' : 'cafe')],
        },
      },
      [
        code('NO_ELIGIBLE_CANDIDATES'),
        check(
          'filter',
          'residualOutcome.filtered.0.reason',
          'CATEGORY_MISMATCH',
        ),
      ],
    ),
  );
}

for (const [index, [firstRoot, firstType]] of allRoots.entries()) {
  for (const [secondRoot, secondType] of allRoots.slice(index + 1)) {
    // At equal support, the high preference wins the sole slot, while the
    // lower preference still exercises the candidate competition contract.
    scenarios.push(
      scenario(
        'planner-collision-' + firstRoot + '-' + secondRoot,
        'planner',
        'Hai root cạnh tranh một slot; tín hiệu high thắng normal với cùng số người',
        {
          tags: [[tag(firstRoot, 'normal'), tag(secondRoot, 'high')]],
          places: { [secondType]: [makePlace('a', secondType)] },
        },
        [
          success,
          check('planner', 'groupPlan.groups', [secondRoot]),
          check('planner', 'groupPlan.omittedGroups', 1),
          check('places', 'input.includedType', secondType),
        ],
      ),
    );
  }
}

for (const [child, type] of [
  ['food_noodles', 'noodle_shop'],
  ['food_hot_pot', 'hot_pot_restaurant'],
  ['food_pizza', 'pizza_restaurant'],
  ['food_sushi', 'sushi_restaurant'],
  ['food_seafood', 'seafood_restaurant'],
  ['food_vegetarian', 'vegetarian_restaurant'],
] as const) {
  scenarios.push(
    scenario(
      'planner-query-' + child,
      'planner',
      'Tag con được dành slot query thứ hai và phân loại đúng',
      {
        tags: [[tag(child)]],
        config: { providerCallBudget: 2 },
        places: { restaurant: [], [type]: [makePlace('a', type)] },
      },
      [
        success,
        check('planner', 'groupPlan.jobs.1.includedType', type),
        count('places', 2),
        check('filter', 'eligible.0.normalizedTags', ['food', child]),
      ],
    ),
  );
}

for (const [id, values] of [
  ['rating-missing', { userRatingCount: 12 }],
  ['count-missing', { rating: 4.2 }],
  ['both-missing', {}],
  ['zero-reviews', { rating: 4.2, userRatingCount: 0 }],
  ['zero-rating', { rating: 0, userRatingCount: 999 }],
  ['reference-reviews', { rating: 5, userRatingCount: 999 }],
  ['above-reference', { rating: 5, userRatingCount: 1234 }],
] as const) {
  const expected = id.endsWith('missing') ? 0.6 : id.startsWith('zero') ? 0 : 1;
  scenarios.push(
    scenario(
      'quality-' + id,
      'ranking',
      'Điểm chất lượng theo trường rating và review count',
      { places: { cafe: [{ ...makePlace('a'), ...values }] } },
      [success, check('ranking', 'features.0.placeQualityUtility', expected)],
    ),
  );
}

for (const [minute, hour, status] of [
  [29, 0, 'CLOSED'],
  [30, 0, 'CLOSED'],
  [31, 0, 'CLOSING_SOON'],
  [59, 1, 'CLOSING_SOON'],
  [0, 2, 'NOT_SOON'],
  [1, 2, 'NOT_SOON'],
] as const) {
  const place = {
    ...throughMidnight,
    regularOpeningHours: {
      ...throughMidnight.regularOpeningHours,
      periods: [
        {
          open: throughMidnight.regularOpeningHours.periods[0].open,
          close: { day: 6, hour, minute },
        },
      ],
    },
  };
  scenarios.push(
    scenario(
      'opening-close-' + hour + '-' + minute,
      'opening',
      'Biên giờ đóng và cửa sổ closing penalty',
      {
        filters: { openingFilter: 'OPEN_AT_SCHEDULED_TIME' },
        places: { cafe: [place] },
      },
      status === 'CLOSED'
        ? [
            code('NO_ELIGIBLE_CANDIDATES'),
            check(
              'filter',
              'openingPolicy.filtered.0.reason',
              'SCHEDULED_CLOSED',
            ),
          ]
        : [
            success,
            check(
              'filter',
              'closingCandidates.0.closingEvidence.status',
              status,
            ),
          ],
    ),
  );
}
scenarios.push(
  scenario(
    'opening-no-evidence',
    'opening',
    'Thiếu giờ mở được giữ với trạng thái UNKNOWN',
    { filters: { openingFilter: 'OPEN_AT_SCHEDULED_TIME' } },
    [
      success,
      check(
        'filter',
        'openingPolicy.candidates.0.scheduledOpeningStatus',
        'UNKNOWN',
      ),
    ],
  ),
  scenario(
    'opening-provider-request-now',
    'opening',
    'OPEN_AT_REQUEST_TIME bật điều kiện openNow ở Places',
    { filters: { openingFilter: 'OPEN_AT_REQUEST_TIME' } },
    [success, check('places', 'input.openNow', true)],
  ),
  scenario(
    'routes-http-reversed',
    'routes',
    'Adapter ghép index dù HTTP trả element đảo thứ tự',
    {
      routeHttp: 'reversed',
      places: { cafe: [makePlace('a'), makePlace('b')] },
    },
    [
      success,
      count('routes-http', 1),
      check('routes', 'features.0.participantId', 'p-02'),
      check('ranking', 'features.0.etaSeconds', 300),
      check('ranking', 'features.1.etaSeconds', 310),
    ],
  ),
  scenario(
    'routes-http-retry',
    'routes',
    'Một 429 được retry và thành công trong budget',
    { routeHttp: 'retry' },
    [
      success,
      count('routes-http', 2),
      check('routes-http', 'status', 429, { attempt: 1 }),
    ],
  ),
  scenario(
    'routes-http-retry-budget',
    'routes',
    'Hết attempt budget trước lần retry và không fallback traffic',
    {
      routeHttp: 'retry',
      routing: 'TRAFFIC_AWARE',
      providerBudget: {
        placesAttempts: 4,
        routesAttempts: 1,
        routeElements: 50,
        concurrency: 2,
        deadlineMs: 5000,
      },
    },
    [
      code('ROUTE_MATRIX_UNAVAILABLE'),
      check('provider-accounting', 'blocked.attempt_limit', 1),
      count('routes-http', 1),
      count('routes-request', 1),
    ],
  ),
  scenario(
    'routes-http-element-budget',
    'routes',
    'Hết element budget trước dispatch',
    {
      routeHttp: 'reversed',
      providerBudget: {
        placesAttempts: 4,
        routesAttempts: 3,
        routeElements: 1,
        concurrency: 2,
        deadlineMs: 5000,
      },
    },
    [
      code('ROUTE_MATRIX_UNAVAILABLE'),
      check('provider-accounting', 'blocked.element_limit', 1),
      count('routes-http', 0),
    ],
  ),
  scenario(
    'routes-http-partial',
    'routes',
    'Bỏ ứng viên có response thiếu element của một người',
    {
      routeHttp: 'partial',
      places: { cafe: [makePlace('a'), makePlace('b')] },
    },
    [
      success,
      check(
        'routes-outcome',
        'outcome.failures.0.providerCode',
        'MISSING_ELEMENT',
      ),
      shown('b'),
    ],
  ),
  scenario(
    'places-http-wire',
    'search',
    'Adapter gửi includedType và chuẩn hóa primaryType',
    { placesHttp: 'success' },
    [
      success,
      check('places-http', 'body.includedType', 'cafe'),
      check('places', 'occurrences.0.primaryType', 'cafe'),
      shown('a'),
    ],
  ),
  scenario(
    'places-http-retry',
    'search',
    'Places HTTP 503 được retry trong cùng query',
    { placesHttp: 'retry' },
    [
      success,
      count('places-http', 2),
      check('places-http', 'status', 503, { attempt: 1 }),
      count('places', 1),
    ],
  ),
  scenario(
    'places-http-denied',
    'search',
    'Places HTTP 403 kết thúc mà không gọi Routes',
    { placesHttp: 'denied' },
    [
      code('PLACE_SEARCH_UNAVAILABLE'),
      count('places-http', 1),
      count('routes-request', 0),
    ],
  ),
  scenario(
    'places-http-malformed',
    'search',
    'JSON không hợp lệ không sinh ứng viên giả',
    { placesHttp: 'malformed' },
    [
      code('PLACE_SEARCH_UNAVAILABLE'),
      count('routes-request', 0),
      count('ranking', 0),
    ],
  ),
  scenario(
    'weather-http-hour',
    'weather',
    'Forecast đúng giờ được chuyển thành quyết định lọc',
    {
      ...weatherGroup,
      weatherHttp: 'success',
      filters: { weatherPolicy: 'FILTER_OUTDOOR' },
    },
    [
      success,
      count('weather-http', 1),
      check('weather', 'result.availability', 'AVAILABLE'),
      check('filter', 'weatherPolicy.filtered.0.reason', 'WEATHER_UNSUITABLE'),
    ],
  ),
);
for (const mode of ['malformed', 'unavailable'] as const) {
  scenarios.push(
    scenario(
      'weather-http-' + mode,
      'weather',
      'Adapter trả unavailable và giữ ứng viên khi forecast lỗi',
      {
        ...parkOnly,
        weatherHttp: mode,
        filters: { weatherPolicy: 'FILTER_OUTDOOR' },
      },
      [
        success,
        count('weather-http', 1),
        check('weather', 'result.availability', 'UNAVAILABLE'),
        shown('a-park'),
      ],
    ),
  );
}

for (const [id, basis, lowerVnd, upperVnd, expected] of [
  ['google', 'GOOGLE_UNKNOWN', 120_000, 150_000, 'UNKNOWN_UNIT'],
  ['hour', 'PER_HOUR', 120_000, 150_000, 'NON_PERSON_UNIT'],
  ['group', 'PER_GROUP', 120_000, 150_000, 'NON_PERSON_UNIT'],
  ['room', 'PER_ROOM', 120_000, 150_000, 'NON_PERSON_UNIT'],
  ['equal', 'PER_PERSON', 100_000, 130_000, 0],
  ['over', 'PER_PERSON', 100_001, 130_000, 2],
  ['below', 'PER_PERSON', 99_999, 130_000, 0],
  ['free', 'FREE_ADMISSION', 0, undefined, 0],
  ['nominal', 'PER_PERSON', 1, undefined, 'NOMINAL_RANGE'],
  ['reversed', 'PER_PERSON', 130_000, 120_000, 'INVALID_RANGE'],
] as const) {
  scenarios.push(
    scenario(
      'budget-price-' + id,
      'ranking',
      'Tín hiệu giá có hoặc thiếu đơn vị so với budget',
      { budgetVnd: 100_000, prices: { a: { basis, lowerVnd, upperVnd } } },
      [
        success,
        shown('a'),
        typeof expected === 'number'
          ? check('shadow', 'budget.possiblyOver', expected)
          : check('shadow', 'budget.candidateUnknownReasons.' + expected, 1),
      ],
    ),
  );
}

for (const [size, amenity, expectedPenalty] of [
  [2, false, 0],
  [9, false, 0],
  [10, false, 1],
  [11, false, 1],
  [10, true, 0],
  [10, null, 0],
] as const) {
  scenarios.push(
    scenario(
      'suitability-' + size + '-' + amenity,
      'ranking',
      'Biên cỡ nhóm và bằng chứng goodForGroups',
      {
        shadow: true,
        members: size,
        places: {
          cafe: [
            {
              ...makePlace('a'),
              amenities: { groupsRequested: true, goodForGroups: amenity },
            },
            {
              ...makePlace('b'),
              amenities: { groupsRequested: true, goodForGroups: true },
            },
          ],
        },
        topK: 1,
      },
      [
        success,
        check('shadow', 'suitability.penalizedCount', expectedPenalty),
        check('shadow', 'suitability.topKEntriesChanged', expectedPenalty),
        shown(amenity === false ? 'b' : 'a'),
      ],
    ),
  );
}
for (const [limit, expected] of [
  [null, 0],
  [299, 2],
  [300, 0],
  [301, 0],
  [150, 2],
] as const) {
  scenarios.push(
    scenario(
      'travel-limit-' + limit,
      'ranking',
      'So ETA từng người với giới hạn hành trình',
      { shadow: true, travelLimitSeconds: limit },
      [
        success,
        check('shadow', 'travel.baseline.overLimit', expected),
        shown('a'),
      ],
    ),
  );
}

for (const relocated of [false, true]) {
  scenarios.push(
    scenario(
      'routes-cache-' + (relocated ? 'changed-coordinate' : 'same-coordinate'),
      'routes',
      'Xét lại kết quả Routes khi cùng ID xuất hiện ở vòng rộng hơn',
      {
        policy: 'average-adaptive',
        unreachableAtOriginalLocation: placeKey('a'),
        config: { providerCallBudget: 2 },
        pages: {
          'cafe:2000:first': { candidates: [makePlace('a')] },
          'cafe:3000:first': {
            candidates: [
              makePlace('a', 'cafe', center.latitude - (relocated ? 0.001 : 0)),
              makePlace('b', 'cafe', center.latitude + 0.02),
            ],
          },
        },
      },
      [
        success,
        count('places', 2),
        count('routes-request', 2),
        check(
          'routes-request',
          'batch.destinations.length',
          relocated ? 2 : 1,
          { attempt: 2 },
        ),
        check('ranking', 'ranking.length', relocated ? 2 : 1),
      ],
    ),
  );
}

for (const [initialRadius, delta, expectedRounds] of [
  [2000, 0.0195, 2],
  [2000, 0.03, 3],
  [2000, 0.039, 3],
  [8500, 0.086, 3],
  [9500, 0.087, 2],
  [10_000, 0.091, 1],
] as const) {
  const inside = delta < 0.09 && (initialRadius >= 8500 || delta < 0.035);
  scenarios.push(
    scenario(
      'search-radius-user-cap-' + initialRadius + '-' + delta,
      'search',
      'Nới lần hai, giữ chặn bán kính tối đa và phân biệt hết vòng với tìm thành công',
      {
        policy: 'average-adaptive',
        filters: { radiusMeters: initialRadius },
        places: { cafe: [makePlace('a', 'cafe', center.latitude + delta)] },
      },
      [
        inside ? success : code('NO_ELIGIBLE_CANDIDATES'),
        count('radius', expectedRounds),
        count('places', 1),
      ],
    ),
  );
}

for (const [root, type] of allRoots) {
  const competing = root === 'coffee' ? 'park' : 'cafe';
  for (const [id, primaryType, categories, allowed] of [
    ['primary-over-conflict', type, [type, competing], true],
    ['unrecognized-primary', 'fixture_unknown', [type], true],
    ['secondary-multiple-roots', 'fixture_unknown', [type, competing], false],
  ] as const) {
    scenarios.push(
      scenario(
        'taxonomy-' + id + '-' + root,
        'search',
        'Phân biệt primary được nhận diện, fallback secondary và đa root cho query ' +
          type,
        {
          tags: [[tag(root)]],
          places: {
            [type]: [
              {
                ...makePlace('a', type),
                primaryType,
                categories: [...categories],
              },
            ],
          },
        },
        allowed
          ? [
              success,
              check('filter', 'eligible.0.taxonomyEvidence.category', root),
              shown('a'),
            ]
          : [
              code('NO_ELIGIBLE_CANDIDATES'),
              check(
                'filter',
                'residualOutcome.filtered.0.candidate.taxonomyEvidence.category',
                'UNKNOWN',
              ),
            ],
      ),
    );
  }
}

const effectiveCurrentHours = {
  source: 'CURRENT' as const,
  coverageStartDate: '2026-12-18',
  coverageEndDate: '2026-12-19',
  periods: [
    {
      open: { day: 5, hour: 20, minute: 0, date: '2026-12-18' },
      close: { day: 6, hour: 2, minute: 0, date: '2026-12-19' },
    },
  ],
};
const openingEvidence: Array<
  [string, PlaceCandidate, string, string | undefined]
> = [
  [
    'current-on-day',
    { ...throughMidnight, currentOpeningHours: effectiveCurrentHours },
    'CURRENT',
    undefined,
  ],
  [
    'current-out-of-range',
    {
      ...throughMidnight,
      currentOpeningHours: {
        ...effectiveCurrentHours,
        coverageStartDate: '2026-12-20',
        coverageEndDate: '2026-12-21',
      },
    },
    'REGULAR',
    undefined,
  ],
  [
    'current-no-coverage',
    {
      ...throughMidnight,
      currentOpeningHours: {
        source: 'CURRENT',
        periods: throughMidnight.regularOpeningHours.periods,
      },
    },
    'NONE',
    'MISSING_OR_INVALID_CURRENT_HOURS_COVERAGE',
  ],
  [
    'current-coverage-from-periods',
    {
      ...throughMidnight,
      currentOpeningHours: {
        source: 'CURRENT',
        periods: effectiveCurrentHours.periods,
      },
    },
    'CURRENT',
    undefined,
  ],
  [
    'current-empty-periods',
    {
      ...throughMidnight,
      currentOpeningHours: {
        ...effectiveCurrentHours,
        periods: [],
      },
    },
    'NONE',
    'MISSING_OR_INVALID_OPENING_PERIODS',
  ],
  [
    'iana-zone',
    {
      ...throughMidnight,
      timeZoneId: 'Asia/Ho_Chi_Minh',
      utcOffsetMinutes: undefined,
    },
    'REGULAR',
    undefined,
  ],
  [
    'invalid-zone',
    { ...throughMidnight, timeZoneId: 'Fixture/Unknown' },
    'NONE',
    'MISSING_OR_INVALID_TIMEZONE',
  ],
  [
    'offset-out-of-range',
    { ...throughMidnight, utcOffsetMinutes: 841 },
    'NONE',
    'MISSING_OR_INVALID_TIMEZONE',
  ],
  [
    'malformed-hour',
    {
      ...throughMidnight,
      regularOpeningHours: {
        ...throughMidnight.regularOpeningHours,
        periods: [{ open: { day: 5, hour: 25, minute: 0 } }],
      },
    },
    'NONE',
    'MISSING_OR_INVALID_OPENING_PERIODS',
  ],
];
for (const [id, place, source, reason] of openingEvidence) {
  scenarios.push(
    scenario(
      'opening-evidence-' + id,
      'opening',
      'Nguồn evidence khi có CURRENT và timezone không chắc chắn',
      {
        filters: { openingFilter: 'OPEN_AT_SCHEDULED_TIME' },
        places: { cafe: [place] },
      },
      [
        success,
        check(
          'filter',
          'openingPolicy.candidates.0.openingEvidence.source',
          source,
        ),
        ...(reason
          ? [
              check(
                'filter',
                'openingPolicy.candidates.0.openingEvidence.reason',
                reason,
              ),
            ]
          : []),
      ],
    ),
  );
}

for (const [id, subjectTags, expected] of [
  ['high', [tag('coffee')], 1],
  ['normal', [tag('coffee', 'normal')], 0.6],
  ['avoid', [tag('coffee', 'avoid')], 0.1],
  ['unrelated', [tag('park', 'avoid')], 0.6],
  ['missing', [], 0.6],
  [
    'profile-fallback',
    [{ ...tag('coffee'), source: 'profile_fallback' as const }],
    1,
  ],
] as const) {
  for (const mode of ['regular', 'title-missing', 'quality-missing'] as const) {
    const place = {
      ...makePlace('a'),
      name: mode === 'title-missing' ? '' : 'Fixture a',
      ...(mode === 'quality-missing'
        ? {}
        : { userRatingCount: 999, rating: 4 }),
    };
    scenarios.push(
      scenario(
        'utility-' + id + '-' + mode,
        'ranking',
        'Tách utility sở thích khỏi tên và chất lượng ứng viên',
        {
          tags: [[...subjectTags], [tag('coffee')]],
          places: { cafe: [place] },
        },
        [
          success,
          check('ranking', 'features.0.preferenceUtility', expected),
          check(
            'ranking',
            'features.0.placeQualityUtility',
            mode === 'quality-missing' ? 0.6 : 0.8,
          ),
        ],
      ),
    );
  }
}

for (const [limit, expected] of [
  [0, 0],
  [1, 0],
  [2, 1],
  [3, 1],
  [4, 1],
] as const) {
  const fixture: Fixture = {
    routeHttp: 'reversed',
    routing: 'TRAFFIC_AWARE',
    providerBudget: {
      placesAttempts: 4,
      routesAttempts: 3,
      routeElements: limit,
      concurrency: 2,
      deadlineMs: 5000,
    },
  };
  scenarios.push(
    scenario(
      'routes-pair-budget-' + limit,
      'routes',
      'Hạn mức element trước và đúng ranh giới hai thành viên',
      fixture,
      [
        expected ? success : code('ROUTE_MATRIX_UNAVAILABLE'),
        count('routes-http', expected),
      ],
    ),
  );
}

for (const [id, filters, place, expected] of [
  [
    'radius-cap',
    { radiusMeters: 10_001 },
    makePlace('a'),
    'INVALID_RECOMMENDATION_REQUEST',
  ],
  ['zero-results', {}, null, 'NO_ELIGIBLE_CANDIDATES'],
  ['no-place-id', {}, makePlace(''), 'NO_ELIGIBLE_CANDIDATES'],
  [
    'rating-negative',
    {},
    { ...makePlace('a'), rating: -0.1, userRatingCount: 5 },
    'INVALID_RECOMMENDATION_NUMERIC',
  ],
  [
    'rating-overflow',
    {},
    { ...makePlace('a'), rating: 5.1, userRatingCount: 5 },
    'INVALID_RECOMMENDATION_NUMERIC',
  ],
  [
    'rating-count-negative',
    {},
    { ...makePlace('a'), rating: 4, userRatingCount: -1 },
    'INVALID_RECOMMENDATION_NUMERIC',
  ],
  [
    'rating-count-fraction',
    {},
    { ...makePlace('a'), rating: 4, userRatingCount: 0.5 },
    'INVALID_RECOMMENDATION_NUMERIC',
  ],
] as const) {
  scenarios.push(
    scenario(
      'boundary-' + id,
      'quality',
      'Đầu vào ở biên không sinh kết quả recommendation sai',
      { filters, places: { cafe: place ? [place] : [] } },
      [code(expected), count('read', 0)],
    ),
  );
}

scenarios.push(
  scenario(
    'travel-shadow-top-change',
    'ranking',
    'Travel shadow đổi top-1 khi vượt giới hạn khác nhau giữa hai người',
    {
      shadow: true,
      topK: 1,
      travelLimitsByMember: [300, 320],
      etaByCandidate: { [placeKey('a')]: 380, [placeKey('b')]: 300 },
      places: {
        cafe: [
          { ...makePlace('a'), rating: 5, userRatingCount: 999 },
          makePlace('b'),
        ],
      },
    },
    [
      success,
      check('shadow', 'travel.topKNew', 1),
      check('shadow', 'travel.baseline.overLimit', 2),
      check('shadow', 'travel.shadow.overLimit', 0),
      shown('b'),
    ],
  ),
  scenario(
    'weather-horizon-no-dispatch',
    'weather',
    'Giờ hẹn ngoài horizon giữ địa điểm và không gửi HTTP',
    {
      ...parkOnly,
      weatherHttp: 'success',
      scheduledAt: '2026-12-28T19:00:00+07:00',
      filters: { weatherPolicy: 'FILTER_OUTDOOR' },
    },
    [
      success,
      check('weather', 'result.availability', 'OUT_OF_RANGE'),
      count('weather-http', 0),
      shown('a-park'),
    ],
  ),
);
