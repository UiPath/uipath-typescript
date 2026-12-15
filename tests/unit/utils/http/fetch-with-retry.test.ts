import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchWithRetry, wait } from '../../../../src/utils/http/fetch-with-retry';
import { DEFAULT_RETRY_OPTIONS } from '../../../../src/utils/http/retry-policy';
import { HTTP_TEST_CONSTANTS } from '../../../utils/constants';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('wait', () => {
  it('resolves only after the requested duration has elapsed', async () => {
    vi.useFakeTimers();
    const settled = vi.fn();

    const pending = wait(HTTP_TEST_CONSTANTS.TIMEOUT_MS).then(settled);

    await vi.advanceTimersByTimeAsync(HTTP_TEST_CONSTANTS.TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('treats zero or negative as zero, and still resolves asynchronously', async () => {
    await expect(wait(0)).resolves.toBeUndefined();
    await expect(wait(-1)).resolves.toBeUndefined();
  });

  it('does not resolve synchronously — a queued microtask runs first', async () => {
    const order: string[] = [];

    const pending = wait(0).then(() => order.push('wait'));
    void Promise.resolve().then(() => order.push('microtask'));
    await pending;

    expect(order).toEqual(['microtask', 'wait']);
  });
});

/** A fetch stand-in that stays pending until the signal it was given aborts. */
const fetchUntilAborted = (_url: string, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    if (init?.signal?.aborted) {
      reject(init.signal.reason);
      return;
    }
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
  });

describe('fetchWithRetry', () => {
  const RETRY_SETTINGS = { ...DEFAULT_RETRY_OPTIONS, maxRetries: HTTP_TEST_CONSTANTS.MAX_RETRIES, initialDelayMs: HTTP_TEST_CONSTANTS.RETRY_DELAY_MS };
  const CANCEL_REASON = new Error('cancelled by caller');
  const serverError = () => new Response(null, { status: HTTP_TEST_CONSTANTS.STATUS_SERVICE_UNAVAILABLE });
  const okResponse = () => new Response(null, { status: HTTP_TEST_CONSTANTS.STATUS_OK });

  it('retries a retryable status and returns the later success', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValueOnce(serverError()).mockResolvedValueOnce(okResponse());
    vi.stubGlobal('fetch', fetchMock);

    const pending = fetchWithRetry(HTTP_TEST_CONSTANTS.URL, {}, { retry: RETRY_SETTINGS });
    await vi.advanceTimersByTimeAsync(HTTP_TEST_CONSTANTS.BACKOFF_MAX_DELAY_MS);
    const response = await pending;

    expect(response.status).toBe(HTTP_TEST_CONSTANTS.STATUS_OK);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries after a cancellable delay when a signal is given', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValueOnce(serverError()).mockResolvedValueOnce(okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    const pending = fetchWithRetry(HTTP_TEST_CONSTANTS.URL, {}, { retry: RETRY_SETTINGS, signal: controller.signal });
    await vi.advanceTimersByTimeAsync(HTTP_TEST_CONSTANTS.BACKOFF_MAX_DELAY_MS);
    const response = await pending;

    expect(response.status).toBe(HTTP_TEST_CONSTANTS.STATUS_OK);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('stops waiting to retry as soon as the caller cancels', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue(serverError());
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    const pending = fetchWithRetry(HTTP_TEST_CONSTANTS.URL, {}, { retry: RETRY_SETTINGS, signal: controller.signal });
    const outcome = expect(pending).rejects.toBe(CANCEL_REASON);
    await vi.advanceTimersByTimeAsync(0);
    controller.abort(CANCEL_REASON);

    await outcome;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not wait to retry when the caller has already cancelled', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn().mockImplementation(async () => {
      controller.abort(CANCEL_REASON);
      return serverError();
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchWithRetry(HTTP_TEST_CONSTANTS.URL, {}, { retry: RETRY_SETTINGS, signal: controller.signal })
    ).rejects.toBe(CANCEL_REASON);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('aborts the attempt when the caller cancels mid-request under a timeout', async () => {
    const fetchMock = vi.fn(fetchUntilAborted);
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    const pending = fetchWithRetry(
      HTTP_TEST_CONSTANTS.URL,
      {},
      { retry: RETRY_SETTINGS, timeoutMs: HTTP_TEST_CONSTANTS.TIMEOUT_MS, signal: controller.signal }
    );
    controller.abort(CANCEL_REASON);

    await expect(pending).rejects.toBe(CANCEL_REASON);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('aborts the attempt straight away when the caller had already cancelled under a timeout', async () => {
    const fetchMock = vi.fn(fetchUntilAborted);
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort(CANCEL_REASON);

    await expect(
      fetchWithRetry(
        HTTP_TEST_CONSTANTS.URL,
        {},
        { retry: RETRY_SETTINGS, timeoutMs: HTTP_TEST_CONSTANTS.TIMEOUT_MS, signal: controller.signal }
      )
    ).rejects.toBe(CANCEL_REASON);
  });

  it('warns and still retries when a discarded response body cannot be released', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const releaseError = new Error('release failed');
    const failingWithBody = new Response('unavailable', { status: HTTP_TEST_CONSTANTS.STATUS_SERVICE_UNAVAILABLE });
    vi.spyOn(failingWithBody.body!, 'cancel').mockRejectedValue(releaseError);
    const fetchMock = vi.fn().mockResolvedValueOnce(failingWithBody).mockResolvedValueOnce(okResponse());
    vi.stubGlobal('fetch', fetchMock);

    const pending = fetchWithRetry(HTTP_TEST_CONSTANTS.URL, {}, { retry: RETRY_SETTINGS });
    await vi.advanceTimersByTimeAsync(HTTP_TEST_CONSTANTS.BACKOFF_MAX_DELAY_MS);
    const response = await pending;

    expect(response.status).toBe(HTTP_TEST_CONSTANTS.STATUS_OK);
    expect(warn).toHaveBeenCalledWith('[UiPath SDK] Could not release a discarded response body:', releaseError);
  });
});
