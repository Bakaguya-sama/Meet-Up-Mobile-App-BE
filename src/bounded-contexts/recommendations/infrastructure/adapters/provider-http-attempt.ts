import type {
  AttemptOutcome,
  ProviderAccounting,
  ProviderOperation,
  ProviderRequestProfile,
} from '../../application/services/provider-accounting';

type ProviderResponse = Pick<Response, 'status' | 'ok' | 'json'>;

export async function providerHttpAttempt<T>(
  accounting: ProviderAccounting | undefined,
  details: {
    operation: ProviderOperation;
    profile: ProviderRequestProfile;
    elements: number;
    retry: boolean;
    timeoutMs: number;
  },
  send: (signal: AbortSignal) => Promise<ProviderResponse>,
  read: (response: ProviderResponse) => Promise<T>,
  onHttpError?: (response: ProviderResponse) => Promise<void>,
): Promise<{ response: ProviderResponse; data?: T }> {
  const reservation = accounting?.begin(
    details.operation,
    details.profile,
    details.elements,
    details.retry,
    details.timeoutMs,
  );
  const signal = AbortSignal.timeout(
    reservation?.timeoutMs ?? details.timeoutMs,
  );
  let httpStatus: number | undefined;
  let outcome: AttemptOutcome = 'network_error';
  try {
    const response = await send(signal);
    httpStatus = response.status;
    outcome = response.ok
      ? 'invalid_response'
      : response.status === 429
        ? 'rate_limited'
        : response.status === 408
          ? 'timeout'
          : response.status >= 500
            ? 'server_error'
            : 'client_error';
    if (!response.ok) {
      await onHttpError?.(response);
      return { response };
    }
    const data = await read(response);
    outcome = 'success';
    return { response, data };
  } finally {
    reservation?.finish(signal.aborted ? 'timeout' : outcome, httpStatus);
  }
}
