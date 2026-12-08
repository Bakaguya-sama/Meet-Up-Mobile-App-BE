import { GeminiPreferenceSuggestionAdapter } from './gemini-preference-suggestion.adapter';
import type { PreferenceSuggestionInput } from '../../application/ports/preference-suggestion.port';

const input: PreferenceSuggestionInput = {
  message: 'cà phê',
  tags: [{ id: 1, code: 'coffee', displayName: 'Cà phê' }],
  state: {
    preferences: [],
    effectivePreferences: [],
    budgetVnd: null,
    budgetAction: 'keep',
    pendingBudgetQuestion: 'none',
    hasChanges: false,
    question: 'activity',
  },
};
const output = {
  preferences: [],
  budget: { action: 'keep', amountVnd: null, evidence: '' },
  clarification: 'activity',
  transcript: null as string | null,
};
const response = (value = output) =>
  new Response(
    JSON.stringify({
      candidates: [
        {
          finishReason: 'STOP',
          content: { parts: [{ text: JSON.stringify(value) }] },
        },
      ],
    }),
    { status: 200 },
  );

describe('Gemini preference provider resilience', () => {
  let request: jest.SpiedFunction<typeof fetch>;
  beforeEach(() => {
    request = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => {
    request.mockRestore();
  });
  it('ignores an echoed transcript for text while retaining the audio transcript', async () => {
    const echo = { ...output, transcript: 'cà phê' };
    request
      .mockResolvedValueOnce(response(echo))
      .mockResolvedValueOnce(response(echo));
    const adapter = new GeminiPreferenceSuggestionAdapter('test-key', 'model');
    await expect(adapter.suggest(input)).resolves.toEqual(output);
    await expect(
      adapter.suggest({
        ...input,
        message: undefined,
        audio: { mimeType: 'audio/wav', data: 'YQ==' },
      }),
    ).resolves.toEqual(echo);
  });
  it('uses the active hierarchical catalog and keeps the extraction schema', async () => {
    const tag = {
      id: 20,
      code: 'food_noodles',
      displayName: 'Quán mì',
      parentActivityTagId: 1,
      aliases: ['mì'],
    };
    request.mockResolvedValueOnce(response()).mockResolvedValueOnce(response());
    const adapter = new GeminiPreferenceSuggestionAdapter('test-key', 'model');
    await adapter.suggest(input);
    await adapter.suggest({ ...input, tags: [tag] });
    const [legacy, pilot] = request.mock.calls.map(([, options]) =>
      JSON.parse(String(options?.body)),
    );
    expect(pilot.generationConfig.responseSchema).toEqual(
      legacy.generationConfig.responseSchema,
    );
    const payload = JSON.parse(pilot.contents[0].parts[0].text);
    expect(payload.catalog).toEqual([tag]);
    expect(pilot.systemInstruction.parts[0].text).toContain(
      'không tự thêm cha',
    );
    expect(legacy.systemInstruction.parts[0].text).not.toContain(
      'không tự thêm cha',
    );
  });

  it('retries one transient response under a shared deadline', async () => {
    request
      .mockResolvedValueOnce(
        new Response('', { status: 503, headers: { 'retry-after': '0' } }),
      )
      .mockResolvedValueOnce(response());
    await expect(
      new GeminiPreferenceSuggestionAdapter('test-key', 'model').suggest(input),
    ).resolves.toEqual(output);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0][1]?.signal).toBe(
      request.mock.calls[1][1]?.signal,
    );
  });
  it.each([
    [401, 'provider_rejected'],
    [429, 'rate_limited'],
  ] as const)(
    'does not retry %s with a long Retry-After',
    async (status, reason) => {
      request.mockResolvedValue(
        new Response('', { status, headers: { 'retry-after': '86400' } }),
      );
      await expect(
        new GeminiPreferenceSuggestionAdapter('test-key', 'model').suggest(
          input,
        ),
      ).rejects.toMatchObject({ reason });
      expect(request).toHaveBeenCalledTimes(1);
    },
  );
  it('aborts a stalled request without leaking raw provider errors', async () => {
    request.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new Error('contains private provider details')),
            { once: true },
          );
        }),
    );
    await expect(
      new GeminiPreferenceSuggestionAdapter('test-key', 'model', 15).suggest(
        input,
      ),
    ).rejects.toMatchObject({ reason: 'timeout', message: 'timeout' });
  });
  it.each(['SAFETY', 'MAX_TOKENS'])(
    'rejects incomplete or blocked %s responses',
    async (finishReason) => {
      request.mockResolvedValue(
        new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason,
                content: { parts: [{ text: JSON.stringify(output) }] },
              },
            ],
          }),
        ),
      );
      await expect(
        new GeminiPreferenceSuggestionAdapter('test-key', 'model').suggest(
          input,
        ),
      ).rejects.toMatchObject({
        reason: finishReason === 'SAFETY' ? 'blocked' : 'invalid_output',
      });
    },
  );
  it('puts credentials only in a header and passes server state without fabricated client turns', async () => {
    request.mockResolvedValue(response());
    await new GeminiPreferenceSuggestionAdapter('private-key', 'model').suggest(
      input,
    );
    const [url, config] = request.mock.calls[0];
    expect(typeof url).toBe('string');
    expect(url).not.toContain('private-key');
    expect(config?.headers).toHaveProperty('x-goog-api-key', 'private-key');
    const body = config?.body;
    expect(typeof body).toBe('string');
    expect(body).toContain('currentDraft');
    expect(body).not.toContain('conversation');
  });
});
