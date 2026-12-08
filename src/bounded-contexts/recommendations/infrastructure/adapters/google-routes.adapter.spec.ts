import { Logger } from '@nestjs/common';
import { ProviderAccounting } from '../../application/services/provider-accounting';
import { GoogleRoutesAdapter } from './google-routes.adapter';

describe('GoogleRoutesAdapter', () => {
  afterEach(() => jest.restoreAllMocks());

  const input = {
    origins: [
      { participantId: 'p1', latitude: 10, longitude: 106 },
      { participantId: 'p2', latitude: 11, longitude: 107 },
    ],
    destinations: [
      {
        canonicalCandidateKey: 'google:c1',
        latitude: 12,
        longitude: 108,
      },
    ],
    travelMode: 'TWO_WHEELER' as const,
    routingPreference: 'TRAFFIC_UNAWARE' as const,
  };

  it('joins out-of-order local indices and maps element failures to NO_ROUTE', async () => {
    const request = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve([
          {
            originIndex: 1,
            destinationIndex: 0,
            condition: 'ROUTE_NOT_FOUND',
            status: { code: 5 },
          },
          {
            originIndex: 0,
            destinationIndex: 0,
            condition: 'ROUTE_EXISTS',
            distanceMeters: 1200,
            duration: '345.5s',
          },
        ]),
    });
    const result = await new GoogleRoutesAdapter('key', request).calculateBatch(
      input,
    );
    expect(result.features).toEqual([
      {
        participantId: 'p1',
        canonicalCandidateKey: 'google:c1',
        etaSeconds: 345.5,
        distanceMeters: 1200,
        status: 'OK',
      },
    ]);
    expect(result.failures).toEqual([
      {
        participantId: 'p2',
        canonicalCandidateKey: 'google:c1',
        status: 'NO_ROUTE',
        providerCode: 'ROUTE_NOT_FOUND',
      },
    ]);
    const firstCall = request.mock.calls[0] as [string, RequestInit];
    expect(typeof firstCall[1].body).toBe('string');
    const requestBody = firstCall[1].body as string;
    expect(JSON.parse(requestBody)).toMatchObject({
      travelMode: 'TWO_WHEELER',
      routingPreference: 'TRAFFIC_UNAWARE',
    });
    expect(JSON.parse(requestBody)).not.toHaveProperty('departureTime');
  });

  it('retries a whole-batch transient failure and returns the contract error', async () => {
    const request = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: () => Promise.resolve({}),
    });
    await expect(
      new GoogleRoutesAdapter('key', request, 2, 100).calculateBatch(input),
    ).rejects.toMatchObject({ code: 'ROUTE_MATRIX_UNAVAILABLE' });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('logs a Google error response with sensitive values redacted', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const key = 'test-api-key';
    const error = {
      status: 'PERMISSION_DENIED',
      message: `Billing disabled for ${key} at 10.123456, 106.234567`,
      details: [{ reason: 'BILLING_DISABLED', metadata: { credential: key } }],
    };
    const request = jest
      .fn()
      .mockResolvedValue(Response.json([{ error }], { status: 403 }));

    await expect(
      new GoogleRoutesAdapter(key, request).calculateBatch(input),
    ).rejects.toMatchObject({ code: 'ROUTE_MATRIX_UNAVAILABLE' });

    expect(request).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        httpStatus: 403,
        googleStatus: 'PERMISSION_DENIED',
        googleReasons: ['BILLING_DISABLED'],
        message: 'Billing disabled for [redacted] at [redacted], [redacted]',
      }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(
      /test-api-key|10\.123456|106\.234567/,
    );
  });

  it('keeps the provider attempt active while reading HTTP error details', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const accounting = new ProviderAccounting();
    let outcomesDuringBody: unknown;
    const request = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => {
        outcomesDuringBody = accounting.snapshot().outcomes;
        return { error: { status: 'PERMISSION_DENIED' } };
      },
    });
    await expect(
      new GoogleRoutesAdapter('test-api-key', request).calculateBatch(
        input,
        accounting,
      ),
    ).rejects.toMatchObject({ code: 'ROUTE_MATRIX_UNAVAILABLE' });
    expect(outcomesDuringBody).toEqual({});
    expect(accounting.snapshot().outcomes).toEqual({ client_error: 1 });
  });

  it('logs the HTTP status and still retries when a quota response is not JSON', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const request = jest
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response('Rate limit', { status: 429 })),
      );

    await expect(
      new GoogleRoutesAdapter('key', request).calculateBatch(input),
    ).rejects.toMatchObject({ code: 'ROUTE_MATRIX_UNAVAILABLE' });

    expect(warn).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ httpStatus: 429, attempt: 1 }),
    );
    expect(warn).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ httpStatus: 429, attempt: 2 }),
    );
  });

  it('logs an unexpected element error from a successful HTTP response', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const request = jest.fn().mockResolvedValue(
      Response.json([
        {
          originIndex: 0,
          destinationIndex: 0,
          condition: 'ROUTE_NOT_FOUND',
          status: { code: 3, message: 'Invalid origin latitude: 95.123456' },
        },
        {
          originIndex: 1,
          destinationIndex: 0,
          condition: 'ROUTE_NOT_FOUND',
          status: { code: 5 },
        },
      ]),
    );

    const result = await new GoogleRoutesAdapter('key', request).calculateBatch(
      input,
    );

    expect(result.failures).toHaveLength(2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        httpStatus: 200,
        entryErrors: [
          { code: 3, message: 'Invalid origin latitude=[redacted]' },
        ],
      }),
    );
  });

  it.each([
    [
      'quota',
      jest.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: () => Promise.resolve({}),
      }),
    ],
    ['timeout', jest.fn().mockRejectedValue(new Error('request timed out'))],
  ])('bounds retries for %s failures', async (_, request) => {
    await expect(
      new GoogleRoutesAdapter('key', request, 2, 1).calculateBatch(input),
    ).rejects.toMatchObject({ code: 'ROUTE_MATRIX_UNAVAILABLE' });
    expect(request).toHaveBeenCalledTimes(2);
  });
});
