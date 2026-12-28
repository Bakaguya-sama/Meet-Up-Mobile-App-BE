import type { RecommendationPlaceSnapshot } from '../../domain/recommendation-run';
import type {
  AiExplanationCache,
  AiExplanationProvider,
} from '../ports/ai-explanation.port';
import { formatTravelTime } from './ai-explanation-context';
import { AiExplanationService } from './ai-explanation.service';

const place = {
  rank: 1,
  explanation: {
    summaryCode: 'FAIR_PARETO_RANKED',
    facts: [
      { key: 'avgEtaSeconds', value: 600, unit: 'SECOND', source: 'ROUTES' },
    ],
    warnings: [],
  },
} as RecommendationPlaceSnapshot;

describe('AiExplanationService', () => {
  const run = { id: 'run', configVersion: 'config-v1' };
  let cache: jest.Mocked<AiExplanationCache>;
  let provider: jest.Mocked<AiExplanationProvider>;

  beforeEach(() => {
    cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    provider = { generate: jest.fn() };
  });

  it('uses the same deterministic fallback while provider is disabled', async () => {
    const service = new AiExplanationService(provider, cache, {
      enabled: false,
      ttlSeconds: 86_400,
      model: 'gemini-2.5-flash-lite',
    });
    await expect(service.explain(run, place)).resolves.toEqual(
      await service.explain(run, place),
    );
    expect(provider.generate).not.toHaveBeenCalled();
  });

  it.each([new Error('timeout'), new Error('network')])(
    'falls back on provider failure',
    async (error) => {
      provider.generate.mockRejectedValue(error);
      const service = new AiExplanationService(provider, cache, {
        enabled: true,
        ttlSeconds: 86_400,
        model: 'gemini-2.5-flash-lite',
      });
      await expect(service.explain(run, place)).resolves.toMatchObject({
        source: 'rule_fallback',
      });
    },
  );

  it('rejects unsupported facts and overlong output', async () => {
    const service = new AiExplanationService(provider, cache, {
      enabled: true,
      ttlSeconds: 86_400,
      model: 'gemini-2.5-flash-lite',
    });
    provider.generate
      .mockResolvedValueOnce({ text: 'claim', factKeys: ['coordinate'] })
      .mockResolvedValueOnce({
        text: 'x'.repeat(1501),
        factKeys: ['avgEtaSeconds'],
      });
    await expect(service.explain(run, place)).resolves.toMatchObject({
      source: 'rule_fallback',
    });
    await expect(service.explain(run, place)).resolves.toMatchObject({
      source: 'rule_fallback',
    });
  });

  it('rejects provider output that does not match the structured schema', async () => {
    provider.generate.mockResolvedValue({
      text: 42,
      factKeys: 'avgEtaSeconds',
    } as never);
    const service = new AiExplanationService(provider, cache, {
      enabled: true,
      ttlSeconds: 86_400,
      model: 'gemini-2.5-flash-lite',
    });
    await expect(service.explain(run, place)).resolves.toMatchObject({
      source: 'rule_fallback',
    });
  });

  it('caches only validated output and projects aggregate facts', async () => {
    provider.generate.mockResolvedValue({
      text: 'The group is expected to take about 10 minutes to get here on average.',
      factKeys: ['avgEtaSeconds'],
    });
    const service = new AiExplanationService(provider, cache, {
      enabled: true,
      ttlSeconds: 86_400,
      model: 'gemini-2.5-flash-lite',
    });
    await expect(service.explain(run, place)).resolves.toMatchObject({
      source: 'ai',
      factKeys: ['avgEtaSeconds'],
    });
    expect(cache.set).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      86_400,
    );
    expect(provider.generate.mock.calls[0]?.[0].userPrompt).not.toMatch(
      /latitude|longitude|memberFeatures|token|email/i,
    );
  });

  it('uses a valid cache hit without provider access and repairs corrupt cache entries', async () => {
    cache.get
      .mockResolvedValueOnce({
        text: 'The group is expected to take about 10 minutes to get here on average.',
        factKeys: ['avgEtaSeconds'],
      })
      .mockResolvedValueOnce({ text: '', factKeys: ['unsupported'] });
    provider.generate.mockResolvedValue({
      text: 'The group is expected to take about 10 minutes to get here on average.',
      factKeys: ['avgEtaSeconds'],
    });
    const service = new AiExplanationService(provider, cache, {
      enabled: true,
      ttlSeconds: 86_400,
      model: 'gemini-2.5-flash-lite',
    });
    await expect(service.explain(run, place)).resolves.toMatchObject({
      text: 'The group is expected to take about 10 minutes to get here on average.',
      source: 'ai',
    });
    expect(provider.generate).not.toHaveBeenCalled();
    await expect(service.explain(run, place)).resolves.toMatchObject({
      text: 'The group is expected to take about 10 minutes to get here on average.',
      source: 'ai',
    });
    expect(cache.remove).toHaveBeenCalled();
    expect(provider.generate).toHaveBeenCalledTimes(1);
  });

  it('invalidates cache identity when config/model/prompt/schema versions change', async () => {
    provider.generate.mockResolvedValue({
      text: 'The group is expected to take about 10 minutes to get here on average.',
      factKeys: ['avgEtaSeconds'],
    });
    const first = new AiExplanationService(provider, cache, {
      enabled: true,
      ttlSeconds: 86_400,
      model: 'gemini-2.5-flash-lite',
      promptVersion: 'prompt-v1',
      schemaVersion: 'schema-v1',
    });
    const second = new AiExplanationService(provider, cache, {
      enabled: true,
      ttlSeconds: 86_400,
      model: 'gemini-2.5-flash-lite-v2',
      promptVersion: 'prompt-v2',
      schemaVersion: 'schema-v2',
    });
    await first.explain(run, place);
    await second.explain({ ...run, configVersion: 'config-v2' }, place);
    const keys = cache.get.mock.calls.map(([key]) => key);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('falls back without provider access when cache access fails', async () => {
    cache.get.mockRejectedValue(new Error('redis unavailable'));
    const service = new AiExplanationService(provider, cache, {
      enabled: true,
      ttlSeconds: 86_400,
      model: 'gemini-2.5-flash-lite',
    });
    await expect(service.explain(run, place)).resolves.toMatchObject({
      source: 'rule_fallback',
    });
    expect(provider.generate).not.toHaveBeenCalled();
  });

  it('uses separate cache keys and passes requested language for vi vs en', async () => {
    provider.generate
      .mockResolvedValueOnce({
        text: 'Cả nhóm dự kiến mất trung bình khoảng 10 phút để đến đây.',
        factKeys: ['avgEtaSeconds'],
      })
      .mockResolvedValueOnce({
        text: 'The group is expected to take about 10 minutes to get here on average.',
        factKeys: ['avgEtaSeconds'],
      });
    const service = new AiExplanationService(provider, cache, {
      enabled: true,
      ttlSeconds: 86_400,
      model: 'gemini-2.5-flash-lite',
    });

    await expect(service.explain(run, place, 'vi')).resolves.toMatchObject({
      text: 'Cả nhóm dự kiến mất trung bình khoảng 10 phút để đến đây.',
      source: 'ai',
    });
    await expect(service.explain(run, place, 'en')).resolves.toMatchObject({
      text: 'The group is expected to take about 10 minutes to get here on average.',
      source: 'ai',
    });

    const keys = cache.get.mock.calls.map(([key]) => key);
    expect(keys[0]).not.toBe(keys[1]);
    expect(provider.generate.mock.calls[0]?.[0].systemInstruction).toContain(
      'Write text in Vietnamese.',
    );
    expect(provider.generate.mock.calls[1]?.[0].systemInstruction).toContain(
      'Write text in English.',
    );
  });
  it.each([
    0, 1, 29, 30, 59, 60, 90, 91, 300, 900, 1800, 2700, 3540, 3600, 5400, 7200,
  ])(
    'formats %s seconds without raw seconds or rounding a short trip to zero',
    (seconds) => {
      const rendered = formatTravelTime(seconds, 'vi');
      expect(rendered).not.toMatch(/giây|\b0 phút/);
      if (seconds < 60) expect(rendered).toBe('chưa đến một phút');
      if (seconds === 91) expect(rendered).toBe('khoảng 2 phút');
      if (seconds === 5400) expect(rendered).toBe('khoảng 1 giờ 30 phút');
    },
  );

  it.each([
    'Utility is 0.824.',
    'The group takes 91 seconds.',
    'The group takes 45 minutes.',
    'It takes 10 hours.',
    'Parking is available.',
    'The place is currently open.',
    'The group takes 99% less time.',
    '   ',
  ])('rejects unsupported output %s', async (text) => {
    provider.generate.mockResolvedValue({ text, factKeys: ['avgEtaSeconds'] });
    const service = new AiExplanationService(provider, cache, {
      enabled: true,
      model: 'fixture',
      ttlSeconds: 60,
    });
    expect(await service.explain(run, place)).toMatchObject({
      source: 'rule_fallback',
      text: expect.stringContaining('about 10 minutes'),
    });
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('projects historical facts without mutating them and uses the real ETA range', async () => {
    const snapshot = {
      ...place,
      etaRangeSeconds: 0,
      explanation: {
        ...place.explanation,
        warnings: ['POSSIBLE_RAIN'],
        facts: [
          { key: 'avgEtaSeconds', value: 91 },
          { key: 'maxEtaSeconds', value: 91 },
          { key: 'scheduledOpeningStatus', value: 'OPEN' },
          { key: 'groupUtility', value: 0.824 },
        ],
      },
    } as RecommendationPlaceSnapshot;
    const before = JSON.stringify(snapshot);
    provider.generate.mockRejectedValue(new Error('429'));
    const service = new AiExplanationService(provider, cache, {
      enabled: true,
      model: 'fixture',
      ttlSeconds: 60,
    });
    expect(await service.explain(run, snapshot, 'vi')).toMatchObject({
      text: 'Cả nhóm dự kiến mất trung bình khoảng 2 phút để đến đây. Thời gian di chuyển của mọi người khá đồng đều. Địa điểm dự kiến mở cửa vào giờ hẹn.',
      factKeys: ['avgEtaSeconds', 'maxEtaSeconds', 'scheduledOpeningStatus'],
      source: 'rule_fallback',
    });
    const prompt = provider.generate.mock.calls[0][0];
    expect(prompt.userPrompt).not.toMatch(
      /groupUtility|0.824|POSSIBLE_RAIN|FAIR_PARETO_RANKED|91/,
    );
    expect(JSON.stringify(snapshot)).toBe(before);
    await service.explain(
      run,
      { ...snapshot, canonicalCandidateKey: 'another-place' },
      'vi',
    );
    expect(cache.get.mock.calls[0][0]).not.toBe(cache.get.mock.calls[1][0]);
  });

  it.each([null, undefined, -1, Infinity, NaN])(
    'skips provider when aggregate evidence is unavailable (%s)',
    async (value) => {
      const snapshot = {
        ...place,
        explanation: {
          ...place.explanation,
          facts: [{ ...place.explanation.facts[0], value }],
        },
      } as RecommendationPlaceSnapshot;
      const service = new AiExplanationService(provider, cache, {
        enabled: true,
        model: 'fixture',
        ttlSeconds: 60,
      });
      expect(await service.explain(run, snapshot, 'vi')).toMatchObject({
        source: 'rule_fallback',
        factKeys: [],
        text: expect.stringContaining('chưa có đủ thông tin'),
      });
      expect(provider.generate).not.toHaveBeenCalled();
    },
  );
  it.each([
    [20, 20, 0, 'OPEN', 'under a minute'],
    [600, 720, 240, 'UNKNOWN', 'check the opening hours'],
    [900, 2400, 2100, 'OPEN', 'someone may need about 40 minutes'],
    [1980, 3540, null, 'CLOSED', 'closed at the meeting time'],
    [3300, 3480, 300, null, 'about 55 minutes'],
    [3600, 3600, 0, null, 'about 1 hour'],
    [5400, 6000, 1200, null, 'Travel times vary'],
  ])(
    'explains local evidence for durations %s and %s with range %s and opening %s',
    async (avg, max, range, opening, expected) => {
      const snapshot = {
        ...place,
        etaRangeSeconds: range,
        explanation: {
          ...place.explanation,
          facts: [
            { key: 'avgEtaSeconds', value: avg },
            { key: 'maxEtaSeconds', value: max },
            ...(opening
              ? [{ key: 'scheduledOpeningStatus', value: opening }]
              : []),
          ],
        },
      } as RecommendationPlaceSnapshot;
      const service = new AiExplanationService(provider, cache, {
        enabled: false,
        model: 'fixture',
        ttlSeconds: 60,
      });
      expect((await service.explain(run, snapshot)).text).toContain(expected);
    },
  );

  it('mentions closing relative to the meeting and rejects the opposite opening claim', async () => {
    const snapshot = {
      ...place,
      explanation: {
        ...place.explanation,
        facts: [
          { key: 'scheduledOpeningStatus', value: 'OPEN' },
          { key: 'closingStatus', value: 'CLOSING_SOON' },
          { key: 'secondsUntilClose', value: 1800 },
        ],
      },
    } as RecommendationPlaceSnapshot;
    provider.generate.mockResolvedValue({
      text: 'It will open in 30 minutes.',
      factKeys: ['closingStatus', 'secondsUntilClose'],
    });
    const service = new AiExplanationService(provider, cache, {
      enabled: true,
      model: 'fixture',
      ttlSeconds: 60,
    });
    expect(await service.explain(run, snapshot)).toEqual({
      source: 'rule_fallback',
      text: 'This place is expected to close about 30 minutes after the meetup starts.',
      factKeys: ['closingStatus', 'secondsUntilClose'],
    });
  });

  it('returns the readable fallback when Redis cannot cache a valid explanation', async () => {
    cache.set.mockRejectedValue(new Error('write unavailable'));
    provider.generate.mockResolvedValue({
      text: 'The group is expected to take about 10 minutes to get here on average.',
      factKeys: ['avgEtaSeconds'],
    });
    const service = new AiExplanationService(provider, cache, {
      enabled: true,
      model: 'fixture',
      ttlSeconds: 60,
    });
    expect(await service.explain(run, place)).toMatchObject({
      source: 'rule_fallback',
      text: expect.stringContaining('about 10 minutes'),
    });
  });
  it('uses only the average when a historical maximum is shorter than the average', async () => {
    const snapshot = {
      ...place,
      explanation: {
        ...place.explanation,
        facts: [
          ...place.explanation.facts,
          { key: 'maxEtaSeconds', value: 20 },
        ],
      },
    } as RecommendationPlaceSnapshot;
    const service = new AiExplanationService(provider, cache, {
      enabled: false,
      model: 'fixture',
      ttlSeconds: 60,
    });
    await expect(service.explain(run, snapshot)).resolves.toEqual({
      text: 'The group is expected to take about 10 minutes to get here on average.',
      factKeys: ['avgEtaSeconds'],
      source: 'rule_fallback',
    });
  });

  describe('verified wording', () => {
    const snapshot = {
      ...place,
      canonicalCandidateKey: 'fixture:1',
      etaRangeSeconds: 2100,
      explanation: {
        ...place.explanation,
        facts: [
          { key: 'avgEtaSeconds', value: 900 },
          { key: 'maxEtaSeconds', value: 2400 },
          { key: 'scheduledOpeningStatus', value: 'CLOSED' },
        ],
      },
    } as RecommendationPlaceSnapshot;
    const fullKeys = [
      'avgEtaSeconds',
      'maxEtaSeconds',
      'scheduledOpeningStatus',
    ];
    const travel =
      'Cả nhóm mất trung bình khoảng 15 phút, nhưng có người cần tới khoảng 40 phút.';
    const opening = 'Địa điểm dự kiến không mở cửa vào giờ hẹn.';

    it.each([
      ['Quán mở cửa vào giờ hẹn.', ['scheduledOpeningStatus']],
      ['Mọi người chỉ mất 15 phút để đến đây.', fullKeys],
      ['Trung bình mọi người mất 40 phút, lâu nhất 15 phút.', fullKeys],
      ['Quán có sân vườn và phòng riêng.', fullKeys],
      ['You can meet here.', fullKeys],
      [travel, fullKeys],
      [`${opening} ${travel}`, ['avgEtaSeconds', 'scheduledOpeningStatus']],
      [`${opening} ${travel}`, [...fullKeys, 'avgEtaSeconds']],
    ])('rejects unsupported text or keys: %s', async (text, factKeys) => {
      provider.generate.mockResolvedValue({ text, factKeys });
      const service = new AiExplanationService(provider, cache, {
        enabled: true,
        model: 'fixture',
        ttlSeconds: 60,
      });
      await expect(service.explain(run, snapshot, 'vi')).resolves.toEqual({
        text: `${travel} ${opening}`,
        factKeys: fullKeys,
        source: 'rule_fallback',
      });
      expect(cache.set).not.toHaveBeenCalled();
    });

    it('accepts Gemini selecting a complete paragraph with the opening concern first', async () => {
      const text = `${opening} ${travel}`;
      provider.generate.mockResolvedValue({
        text,
        factKeys: [...fullKeys].reverse(),
      });
      const service = new AiExplanationService(provider, cache, {
        enabled: true,
        model: 'fixture',
        ttlSeconds: 60,
      });
      await expect(service.explain(run, snapshot, 'vi')).resolves.toEqual({
        text,
        factKeys: fullKeys,
        source: 'ai',
      });
      const prompt = JSON.parse(provider.generate.mock.calls[0][0].userPrompt);
      expect(prompt.options).toEqual([`${travel} ${opening}`, text]);
    });

    it('rejects older unsafe wording in cache and generates again', async () => {
      cache.get.mockResolvedValue({
        text: 'Quán mở cửa vào giờ hẹn.',
        factKeys: fullKeys,
      });
      provider.generate.mockResolvedValue({
        text: `${opening} ${travel}`,
        factKeys: fullKeys,
      });
      const service = new AiExplanationService(provider, cache, {
        enabled: true,
        model: 'fixture',
        ttlSeconds: 60,
      });
      expect((await service.explain(run, snapshot, 'vi')).source).toBe('ai');
      expect(cache.remove).toHaveBeenCalledTimes(1);
      expect(provider.generate).toHaveBeenCalledTimes(1);
    });
  });
});
