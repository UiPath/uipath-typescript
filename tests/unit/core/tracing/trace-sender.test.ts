import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UIPATH_TRACE_SESSION } from '@/utils/constants/headers';
import { TRACE_LIMITS, TRACE_RETRY, SpanType } from '@/core/tracing/constants';
import { TraceSender, type PendingRecord, type TraceSenderOptions } from '@/core/tracing/trace-sender';
import type { SpanRecord } from '@/core/tracing/types';
import { FOLDER_KEY } from '@/utils/constants/headers';
import { SESSION_TRACER_TEST_CONSTANTS as C, TRACE_CONTEXT_TEST_CONSTANTS } from '@tests/utils/constants/tracing';

const ROOT_ID = TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID;

function record(id: string, attributes: Record<string, unknown> = {}): PendingRecord {
  return {
    id,
    parentId: ROOT_ID,
    name: `record ${id}`,
    startTime: C.RECORD_TIME,
    endTime: C.RECORD_TIME,
    spanType: SpanType.HTTP_CALL,
    status: 'Ok',
    attributes,
  };
}

const sessionResponse = (traceId: string = C.SERVER_TRACE_ID): Response =>
  new Response(JSON.stringify({ traceId, sessionToken: C.SESSION_TOKEN }), { status: 200 });
const accepted = (): Response => new Response(JSON.stringify({ accepted: 1 }), { status: 202 });
const refused = (status: number, headers?: Record<string, string>): Response => new Response(null, { status, headers });

/** The warnings about a server that could not be reached. */
const outageWarnings = (warn: ReturnType<typeof vi.spyOn>) =>
  warn.mock.calls.filter(([message]) => String(message).includes('could not be reached'));

interface SentRequest {
  url: string;
  init: RequestInit;
  records: SpanRecord[];
}

describe('TraceSender', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let onTraceId: ReturnType<typeof vi.fn>;
  let getToken: ReturnType<typeof vi.fn>;
  let hidden: boolean;

  const createSender = (overrides: Partial<TraceSenderOptions> = {}): TraceSender =>
    new TraceSender({
      appsBaseUrl: C.APPS_BASE_URL,
      getToken,
      rootRecord: () => ({ ...record(ROOT_ID), parentId: undefined, spanType: SpanType.APP_SESSION }),
      onTraceId,
      isHidden: () => hidden,
      ...overrides,
    });

  const requests = (url: string): SentRequest[] =>
    fetchMock.mock.calls
      .filter(([calledUrl]) => calledUrl === url)
      .map(([calledUrl, init]) => ({
        url: calledUrl as string,
        init: init as RequestInit,
        records: init.body ? (JSON.parse(init.body as string) as SpanRecord[]) : [],
      }));
  const spanRequests = (): SentRequest[] => requests(C.SPANS_URL);
  /** Lets every promise the sender is waiting on settle. */
  const settle = () => vi.advanceTimersByTimeAsync(0);

  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
    onTraceId = vi.fn();
    getToken = vi.fn().mockResolvedValue(C.USER_TOKEN);
    fetchMock = vi.fn((url: string) => Promise.resolve(url === C.SESSIONS_URL ? sessionResponse() : accepted()));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('trace session', () => {
    it('starts a trace session with the user token before the first batch', async () => {
      const sender = createSender({ folderKey: C.FOLDER_KEY });

      sender.enqueue([record('a')]);
      await settle();

      const [start] = requests(C.SESSIONS_URL);
      expect(start.init.method).toBe('POST');
      expect(start.init.headers).toMatchObject({ Authorization: `Bearer ${C.USER_TOKEN}`, [FOLDER_KEY]: C.FOLDER_KEY });
      expect(onTraceId).toHaveBeenCalledWith(C.SERVER_TRACE_ID);
    });

    it('sends the app system name in the session start body', async () => {
      const sender = createSender({ appSystemName: 'my-app-system' });

      sender.enqueue([record('a')]);
      await settle();

      const [start] = requests(C.SESSIONS_URL);
      expect(JSON.parse(start.init.body as string)).toEqual({ appSystemName: 'my-app-system' });
    });

    it('starts the session with no body when the page has no app system name', async () => {
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();

      expect(requests(C.SESSIONS_URL)[0].init.body).toBeUndefined();
    });

    it('keeps records and sends nothing while nobody is signed in', async () => {
      getToken.mockRejectedValue(new Error('not signed in'));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      expect(fetchMock).not.toHaveBeenCalled();

      getToken.mockResolvedValue(C.USER_TOKEN);
      await sender.flush();
      expect(spanRequests()[0].records.map((span) => span.id)).toEqual([ROOT_ID, 'a']);
    });

    it('starts the session once for many batches', async () => {
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      sender.enqueue([record('b')]);
      await settle();

      expect(requests(C.SESSIONS_URL)).toHaveLength(1);
      expect(spanRequests()).toHaveLength(2);
    });

    it.each([403, 404, 409])('stops tracing when the session start answers %i', async (status) => {
      fetchMock.mockResolvedValue(refused(status));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      sender.enqueue([record('b')]);
      await settle();

      expect(sender.stopped).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it.each([403, 404, 409])('says once why, by status alone, when the session start answers %i', async (status) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      fetchMock.mockResolvedValue(refused(status));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      sender.enqueue([record('b')]);
      await settle();

      const refusals = warn.mock.calls.filter(([message]) => String(message).includes('refused'));
      expect(refusals).toHaveLength(1);
      expect(String(refusals[0][1])).toMatch(new RegExp(`^${status}: `));
      expect(JSON.stringify(warn.mock.calls)).not.toContain(C.USER_TOKEN);
    });

    it('says why when a batch is refused for good', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      fetchMock.mockImplementationOnce(() => Promise.resolve(sessionResponse()));
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(404)));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('refused'), expect.stringMatching(/^404: /));
    });

    it('tells the tracer once when sending stops for good', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      fetchMock.mockResolvedValue(refused(404));
      const onStop = vi.fn();
      const sender = createSender({ onStop });

      sender.enqueue([record('a')]);
      await settle();
      sender.shutdown();

      expect(onStop).toHaveBeenCalledTimes(1);
    });

    it('keeps the stop even when the tracer fails to stop', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      fetchMock.mockResolvedValue(refused(404));
      const sender = createSender({
        onStop: () => {
          throw new Error('listener gone');
        },
      });

      sender.enqueue([record('a')]);
      await expect(settle()).resolves.not.toThrow();

      expect(sender.stopped).toBe(true);
    });

    it('stops tracing when the session answer carries no usable trace id', async () => {
      fetchMock.mockResolvedValue(new Response(JSON.stringify({ traceId: 'nope', sessionToken: C.SESSION_TOKEN })));
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();

      expect(sender.stopped).toBe(true);
      expect(onTraceId).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('no usable trace session'), { traceIdIsString: true, hasSessionToken: true });
      expect(JSON.stringify(warn.mock.calls)).not.toContain(C.SESSION_TOKEN);
      warn.mockRestore();
    });
  });

  describe('sending', () => {
    it('files every record under the trace id the server issued', async () => {
      const sender = createSender();

      sender.enqueue([record('a'), record('b')]);
      await settle();

      const [batch] = spanRequests();
      expect(batch.init.headers).toMatchObject({
        Authorization: `Bearer ${C.USER_TOKEN}`,
        [UIPATH_TRACE_SESSION]: C.SESSION_TOKEN,
      });
      expect(batch.records.every((span) => span.traceId === C.SERVER_TRACE_ID)).toBe(true);
    });

    it('writes the root record first, and only once per trace', async () => {
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      sender.enqueue([record('b')]);
      await settle();

      const [first, second] = spanRequests();
      expect(first.records.map((span) => span.id)).toEqual([ROOT_ID, 'a']);
      expect(second.records.map((span) => span.id)).toEqual(['b']);
    });

    it('writes the root record alone when asked to send with nothing waiting', async () => {
      const sender = createSender();

      await sender.flush();

      expect(spanRequests()[0].records.map((span) => span.id)).toEqual([ROOT_ID]);
    });

    it('splits what waits into batches of at most 100 records', async () => {
      const sender = createSender();
      const many = Array.from({ length: 150 }, (_, index) => record(`r${index}`));

      sender.enqueue(many);
      await settle();

      const sizes = spanRequests().map((request) => request.records.length);
      expect(sizes).toEqual([TRACE_LIMITS.MAX_RECORDS_PER_BATCH, 51]);
    });

    it('keeps each batch under the size the server accepts', async () => {
      const sender = createSender();
      const large = Array.from({ length: 12 }, (_, index) => record(`r${index}`, { note: 'x'.repeat(30_000) }));

      sender.enqueue(large);
      await settle();

      const bodies = spanRequests().map((request) => (request.init.body as string).length);
      expect(bodies.length).toBeGreaterThan(1);
      expect(Math.max(...bodies)).toBeLessThanOrEqual(TRACE_LIMITS.MAX_BATCH_BYTES);
    });

    it('drops the oldest records once too many wait', async () => {
      getToken.mockRejectedValue(new Error('not signed in'));
      const sender = createSender();
      const large = Array.from({ length: 40 }, (_, index) => record(`r${index}`, { note: 'x'.repeat(30_000) }));

      sender.enqueue(large);
      await settle();
      getToken.mockResolvedValue(C.USER_TOKEN);
      await sender.flush();

      const sent = spanRequests().flatMap((request) => request.records.map((span) => span.id));
      expect(sender.dropped).toBeGreaterThan(0);
      expect(sent).not.toContain('r0');
      expect(sent).toContain('r39');
    });

    it.each([400, 413])('drops a batch the server refuses with %i and carries on', async (status) => {
      fetchMock.mockImplementationOnce(() => Promise.resolve(sessionResponse()));
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(status)));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      sender.enqueue([record('b')]);
      await settle();

      expect(sender.dropped).toBe(1);
      expect(spanRequests()[1].records.map((span) => span.id)).toEqual(['b']);
    });

    it('never rejects when the network fails', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
      const sender = createSender();

      sender.enqueue([record('a')]);

      await expect(sender.flush()).resolves.toBeUndefined();
    });
  });

  describe('unreachable server', () => {
    it('reports the outage once, with the error class and never its message', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      fetchMock.mockRejectedValue(new TypeError(`Failed to fetch ${C.SESSIONS_URL}`));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);
      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS * 2);

      expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
      expect(outageWarnings(warn)).toHaveLength(1);
      expect(outageWarnings(warn)[0][1]).toBe('TypeError');
      expect(JSON.stringify(warn.mock.calls)).not.toContain(C.SESSIONS_URL);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(C.USER_TOKEN);
    });

    it('reports a new outage after the server answered in between', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      fetchMock.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);
      expect(spanRequests()).toHaveLength(1);

      fetchMock.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')));
      sender.enqueue([record('b')]);
      await settle();

      expect(outageWarnings(warn)).toHaveLength(2);
    });
  });

  describe('record limit of a trace', () => {
    const CLOSED_ROOT_NAME = 'closed root';
    const closedRootRecord = () => ({ ...record(ROOT_ID), name: CLOSED_ROOT_NAME, spanType: SpanType.APP_SESSION });
    /** Answers each session start with the next trace id. */
    const issueTraces = (...traceIds: string[]): void => {
      let issued = 0;
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve(url === C.SESSIONS_URL ? sessionResponse(traceIds[Math.min(issued++, traceIds.length - 1)]) : accepted())
      );
    };

    it('moves to a new trace once the trace is full, and drops nothing', async () => {
      issueTraces(C.SERVER_TRACE_ID, C.OTHER_SERVER_TRACE_ID);
      const sender = createSender({ maxRecordsPerTrace: 3, closedRootRecord });

      sender.enqueue([record('a'), record('b'), record('c'), record('d')]);
      await settle();

      const sent = spanRequests().flatMap((request) => request.records);
      const inFirst = sent.filter((span) => span.traceId === C.SERVER_TRACE_ID);
      const inSecond = sent.filter((span) => span.traceId === C.OTHER_SERVER_TRACE_ID);
      expect(inFirst.map((span) => span.id)).toEqual([ROOT_ID, 'a', 'b', ROOT_ID]);
      expect(inFirst.at(-1)!.name).toBe(CLOSED_ROOT_NAME);
      expect(inSecond.map((span) => span.id)).toEqual([ROOT_ID, 'c', 'd']);
      expect(sender.dropped).toBe(0);
      expect(onTraceId).toHaveBeenLastCalledWith(C.OTHER_SERVER_TRACE_ID);
    });

    it('does not leave a full trace while nothing more waits', async () => {
      const sender = createSender({ maxRecordsPerTrace: 3, closedRootRecord });

      sender.enqueue([record('a'), record('b')]);
      await settle();

      expect(requests(C.SESSIONS_URL)).toHaveLength(1);
      expect(spanRequests().flatMap((request) => request.records).map((span) => span.name)).not.toContain(CLOSED_ROOT_NAME);
    });

    it('names the trace before it and counts up, for a full trace and for an ended trace session alike', async () => {
      issueTraces(C.SERVER_TRACE_ID, C.OTHER_SERVER_TRACE_ID);
      const sender = createSender({ maxRecordsPerTrace: 2, closedRootRecord });
      expect(sender.link).toEqual({ sequence: 0 });

      sender.enqueue([record('a')]);
      await settle();
      expect(sender.link).toEqual({ sequence: 1 });

      sender.enqueue([record('b')]);
      await settle();
      expect(sender.link).toEqual({ sequence: 2, previousTraceId: C.SERVER_TRACE_ID });

      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(401)));
      sender.enqueue([record('c')]);
      await settle();
      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);

      expect(sender.link).toEqual({ sequence: 3, previousTraceId: C.OTHER_SERVER_TRACE_ID });
      expect(sender.dropped).toBe(0);
    });

    it('tries the end of a full trace again after a refusal that can be retried, keeping what waits', async () => {
      issueTraces(C.SERVER_TRACE_ID, C.OTHER_SERVER_TRACE_ID);
      const sender = createSender({ maxRecordsPerTrace: 2, closedRootRecord });
      sender.enqueue([record('a')]);
      await settle();

      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(503)));
      sender.enqueue([record('b')]);
      await settle();
      expect(requests(C.SESSIONS_URL)).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);

      const last = spanRequests().at(-1)!;
      expect(last.records.map((span) => span.id)).toEqual([ROOT_ID, 'b']);
      expect(last.records[0].traceId).toBe(C.OTHER_SERVER_TRACE_ID);
      expect(sender.dropped).toBe(0);
    });
  });

  describe('retry', () => {
    it.each([408, 429, 500, 502, 503, 504])('sends the batch again after a %i', async (status) => {
      fetchMock.mockImplementationOnce(() => Promise.resolve(sessionResponse()));
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(status)));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      expect(spanRequests()).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);

      expect(spanRequests()).toHaveLength(2);
      expect(spanRequests()[1].records.map((span) => span.id)).toEqual([ROOT_ID, 'a']);
    });

    it('waits at least half the first retry delay', async () => {
      fetchMock.mockImplementationOnce(() => Promise.resolve(sessionResponse()));
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(503)));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS / 2 - 1);

      expect(spanRequests()).toHaveLength(1);
    });

    it('waits as long as Retry-After asks', async () => {
      fetchMock.mockImplementationOnce(() => Promise.resolve(sessionResponse()));
      fetchMock.mockImplementationOnce(() =>
        Promise.resolve(refused(429, { 'Retry-After': String(C.RETRY_AFTER_SECONDS) }))
      );
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      await vi.advanceTimersByTimeAsync(C.RETRY_AFTER_SECONDS * 1000 - 1);
      expect(spanRequests()).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(1);
      expect(spanRequests()).toHaveLength(2);
    });

    it('holds new records back during a retry wait', async () => {
      fetchMock.mockImplementationOnce(() => Promise.resolve(sessionResponse()));
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(503)));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      sender.enqueue([record('b')]);
      await settle();

      expect(spanRequests()).toHaveLength(1);
    });

    it('starts a new trace session, with its own root record, after a 401', async () => {
      fetchMock.mockImplementationOnce(() => Promise.resolve(sessionResponse()));
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(401)));
      fetchMock.mockImplementationOnce(() => Promise.resolve(sessionResponse(C.OTHER_SERVER_TRACE_ID)));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      expect(onTraceId).toHaveBeenLastCalledWith(undefined);

      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);

      const retried = spanRequests()[1];
      expect(onTraceId).toHaveBeenLastCalledWith(C.OTHER_SERVER_TRACE_ID);
      expect(retried.records.map((span) => span.id)).toEqual([ROOT_ID, 'a']);
      expect(retried.records.every((span) => span.traceId === C.OTHER_SERVER_TRACE_ID)).toBe(true);
    });

    it('gives a batch up after ten failed sends', async () => {
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve(url === C.SESSIONS_URL ? sessionResponse() : refused(503))
      );
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();
      for (let attempt = 1; attempt < TRACE_RETRY.MAX_ATTEMPTS; attempt++) {
        // The longest the wait can be after this many failures.
        await vi.advanceTimersByTimeAsync(Math.min(TRACE_RETRY.MAX_DELAY_MS, TRACE_RETRY.MIN_DELAY_MS * 2 ** (attempt - 1)));
      }

      // After giving the batch up, the sender keeps trying to write the root alone; when the random waits
      // come out short, that try falls inside the time advanced here, so only sends carrying the batch count.
      const sendsOfA = () => spanRequests().filter((request) => request.records.some((sent) => sent.id === 'a'));
      expect(sendsOfA()).toHaveLength(TRACE_RETRY.MAX_ATTEMPTS);
      expect(sender.dropped).toBe(1);

      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MAX_DELAY_MS * 2);
      expect(sendsOfA()).toHaveLength(TRACE_RETRY.MAX_ATTEMPTS);
    });

    it.each([403, 404])('stops tracing when a batch answers %i', async (status) => {
      fetchMock.mockImplementationOnce(() => Promise.resolve(sessionResponse()));
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(status)));
      const sender = createSender();

      sender.enqueue([record('a')]);
      await settle();

      expect(sender.stopped).toBe(true);
      expect(onTraceId).toHaveBeenLastCalledWith(undefined);
    });
  });

  describe('hidden page and close', () => {
    it('sends with keepalive, in batches under the keepalive limit, while the page is hidden', async () => {
      const sender = createSender();
      await sender.flush();
      hidden = true;

      sender.enqueue(Array.from({ length: 4 }, (_, index) => record(`r${index}`, { note: 'x'.repeat(25_000) })));
      await settle();

      const hiddenRequests = spanRequests().slice(1);
      expect(hiddenRequests.length).toBeGreaterThan(1);
      for (const request of hiddenRequests) {
        expect(request.init.keepalive).toBe(true);
        expect((request.init.body as string).length).toBeLessThanOrEqual(TRACE_LIMITS.KEEPALIVE_MAX_BYTES);
      }
    });

    it('sends the closing records at once with keepalive', async () => {
      const sender = createSender();
      await sender.flush();

      sender.close([record('closed')]);

      const last = spanRequests().at(-1)!;
      expect(last.init.keepalive).toBe(true);
      expect(last.records.map((span) => span.id)).toEqual(['closed']);
      expect(last.init.headers).toMatchObject({ [UIPATH_TRACE_SESSION]: C.SESSION_TOKEN });
    });

    it('sends nothing after the closing send', async () => {
      const sender = createSender();
      await sender.flush();
      sender.close([record('closed')]);
      const sent = spanRequests().length;

      sender.enqueue([record('late')]);
      await sender.flush();

      expect(spanRequests()).toHaveLength(sent);
      expect(sender.stopped).toBe(true);
    });

    it('adds waiting records to the closing send only while they fit under the keepalive limit', async () => {
      fetchMock.mockImplementationOnce(() => Promise.resolve(sessionResponse()));
      fetchMock.mockImplementationOnce(() => Promise.resolve(accepted()));
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(503)));
      const sender = createSender();
      await sender.flush();
      sender.enqueue(Array.from({ length: 4 }, (_, index) => record(`r${index}`, { note: 'x'.repeat(25_000) })));
      await settle();

      sender.close([record('closed')]);

      const last = spanRequests().at(-1)!;
      expect(last.records.map((span) => span.id)).toEqual(['closed', 'r0', 'r1']);
      expect((last.init.body as string).length).toBeLessThanOrEqual(TRACE_LIMITS.KEEPALIVE_MAX_BYTES);
    });

    it('sends nothing on close before a trace session exists', () => {
      const sender = createSender();

      sender.close([record('closed')]);

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('does not throw when the closing send cannot start', async () => {
      const sender = createSender();
      await sender.flush();
      fetchMock.mockImplementation(() => {
        throw new TypeError('keepalive body too large');
      });
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      expect(() => sender.close([record('closed')])).not.toThrow();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('last send as the page closed failed'), expect.any(TypeError));
      warn.mockRestore();
    });
  });

  it('forgets what waits and stops sending after shutdown', async () => {
    getToken.mockRejectedValue(new Error('not signed in'));
    const sender = createSender();
    sender.enqueue([record('a')]);
    await settle();

    sender.shutdown();
    getToken.mockResolvedValue(C.USER_TOKEN);
    await sender.flush();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
