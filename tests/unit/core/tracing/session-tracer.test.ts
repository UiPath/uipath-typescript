import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as spanSdk from '@opentelemetry/sdk-trace';
import { createSessionTrace, type SessionTrace } from '@/core/context/session-trace';
import {
  LIFECYCLE_EVENTS,
  SESSION_STATUS,
  SPAN_TYPES,
  TRACE_ATTRIBUTES,
  TRACE_LIMITS,
} from '@/core/tracing/constants';
import { BrowserSessionTracer } from '@/core/tracing/session-tracer';
import type { SpanRecord } from '@/core/tracing/types';
import { AuthenticationError } from '@/core/errors';
import { SESSION_TRACER_TEST_CONSTANTS as C, SPAN_ID_REGEX } from '@tests/utils/constants/tracing';

/** A page to listen to: `document` and `window` as plain event targets. */
class FakeDocument extends EventTarget {
  visibilityState: 'visible' | 'hidden' = 'visible';
}

const button = { tagName: 'BUTTON', id: C.BUTTON_ID, getAttribute: () => null };

describe('BrowserSessionTracer', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let page: FakeDocument;
  let windowTarget: EventTarget;
  let session: SessionTrace;
  let tracer: BrowserSessionTracer;

  const sentRecords = (): SpanRecord[] =>
    fetchMock.mock.calls
      .filter(([url]) => url === C.SPANS_URL)
      .flatMap(([, init]) => JSON.parse((init as RequestInit).body as string) as SpanRecord[]);
  const lastSpanRequest = (): RequestInit =>
    fetchMock.mock.calls.filter(([url]) => url === C.SPANS_URL).at(-1)![1] as RequestInit;
  const recordsOfType = (spanType: string): SpanRecord[] => sentRecords().filter((span) => span.spanType === spanType);
  const rootRecord = (): SpanRecord => recordsOfType(SPAN_TYPES.APP_SESSION).at(-1)!;
  /** Lets the send interval pass, so what was recorded goes out. */
  const sendInterval = () => vi.advanceTimersByTimeAsync(TRACE_LIMITS.SEND_INTERVAL_MS);
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const click = (type = 'click'): void => {
    const event = new Event(type);
    Object.defineProperty(event, 'target', { value: button });
    page.dispatchEvent(event);
  };
  /** Starts the tracer and waits until the server has issued the trace. */
  const startTraced = async (): Promise<void> => {
    tracer.start();
    tracer.onTokenAvailable();
    await settle();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    page = new FakeDocument();
    windowTarget = new EventTarget();
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', windowTarget);
    vi.stubGlobal('location', { pathname: C.PAGE_PATH });
    fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url === C.SESSIONS_URL
          ? new Response(JSON.stringify({ traceId: C.SERVER_TRACE_ID, sessionToken: C.SESSION_TOKEN }))
          : new Response(JSON.stringify({ accepted: 1 }), { status: 202 })
      )
    );
    vi.stubGlobal('fetch', fetchMock);
    session = createSessionTrace();
    tracer = new BrowserSessionTracer({
      sdk: spanSdk,
      session,
      appsBaseUrl: C.APPS_BASE_URL,
      getToken: () => Promise.resolve(C.USER_TOKEN),
      sdkVersion: C.SDK_VERSION,
    });
  });

  afterEach(async () => {
    await tracer.shutdown();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('session root', () => {
    it('writes the root record as running, with the entry page and the SDK version', async () => {
      await startTraced();

      const root = rootRecord();
      expect(root.id).toMatch(SPAN_ID_REGEX);
      expect(root.parentId).toBeUndefined();
      expect(root.traceId).toBe(C.SERVER_TRACE_ID);
      expect(root.attributes).toMatchObject({
        [TRACE_ATTRIBUTES.SESSION_STATUS]: SESSION_STATUS.RUNNING,
        [TRACE_ATTRIBUTES.SESSION_ENTRY_PATH]: C.PAGE_ROUTE,
        [TRACE_ATTRIBUTES.SDK_VERSION]: C.SDK_VERSION,
      });
    });

    it('records that the app opened, under the root', async () => {
      await startTraced();
      await sendInterval();

      const [opened] = recordsOfType(SPAN_TYPES.APP_LIFECYCLE);
      expect(opened.parentId).toBe(rootRecord().id);
      expect(opened.attributes).toMatchObject({
        [TRACE_ATTRIBUTES.LIFECYCLE_EVENT]: LIFECYCLE_EVENTS.OPENED,
        [TRACE_ATTRIBUTES.PAGE_PATH]: C.PAGE_ROUTE,
      });
    });

    it('does nothing when started outside a browser', async () => {
      vi.stubGlobal('document', undefined);

      tracer.start();
      await sendInterval();

      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('trace context', () => {
    it('reports the session id alone until the server has issued the trace', () => {
      tracer.start();

      expect(tracer.traceContext()).toEqual({ traceId: session.traceId });
    });

    it('reports the server trace and the session root between clicks', async () => {
      await startTraced();

      expect(tracer.traceContext()).toEqual({ traceId: C.SERVER_TRACE_ID, spanId: rootRecord().id });
    });

    it('reports the click while it runs, and the root again after it', async () => {
      await startTraced();

      click();
      const during = tracer.traceContext();
      await settle();
      const after = tracer.traceContext();
      await sendInterval();

      const [clicked] = recordsOfType(SPAN_TYPES.CODED_EVENT);
      expect(during).toEqual({ traceId: C.SERVER_TRACE_ID, spanId: clicked.id });
      expect(after).toEqual({ traceId: C.SERVER_TRACE_ID, spanId: rootRecord().id });
    });

    it('keeps the session trace in step with the span it reports', async () => {
      tracer.start();
      expect(session.provider()).toEqual({ traceId: session.traceId });

      tracer.onTokenAvailable();
      await settle();

      expect(session.provider()).toEqual({ traceId: session.traceId, spanId: rootRecord().id });
    });

    it('goes back to the session id alone when the app cannot be traced', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

      await startTraced();

      expect(tracer.traceContext()).toEqual({ traceId: session.traceId });
    });
  });

  describe('clicks', () => {
    it('records a click with the element it came from and no text', async () => {
      await startTraced();

      click();
      await sendInterval();

      const [clicked] = recordsOfType(SPAN_TYPES.CODED_EVENT);
      expect(clicked.name).toBe(`click button#${C.BUTTON_ID}`);
      expect(clicked.parentId).toBe(rootRecord().id);
      expect(clicked.attributes).toEqual({
        [TRACE_ATTRIBUTES.EVENT_NAME]: 'click',
        [TRACE_ATTRIBUTES.EVENT_TARGET]: `button#${C.BUTTON_ID}`,
        [TRACE_ATTRIBUTES.PAGE_PATH]: C.PAGE_ROUTE,
      });
    });

    it('records a form submit', async () => {
      await startTraced();

      click('submit');
      await sendInterval();

      expect(recordsOfType(SPAN_TYPES.CODED_EVENT)[0].attributes[TRACE_ATTRIBUTES.EVENT_NAME]).toBe('submit');
    });
  });

  describe('HTTP calls', () => {
    it('records a request by its method and route, never its ids', async () => {
      await startTraced();

      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      const [call] = recordsOfType(SPAN_TYPES.HTTP_CALL);
      expect(call.name).toBe(`GET ${C.REQUEST_ROUTE}`);
      expect(call.status).toBe('Ok');
      expect(call.attributes).toEqual({
        [TRACE_ATTRIBUTES.HTTP_METHOD]: 'GET',
        [TRACE_ATTRIBUTES.HTTP_ROUTE]: C.REQUEST_ROUTE,
        [TRACE_ATTRIBUTES.HTTP_STATUS_CODE]: 200,
      });
    });

    it('hands the request the trace context of its own record', async () => {
      await startTraced();

      const call = tracer.startHttpCall('GET', C.REQUEST_PATH);
      call?.end({ statusCode: 200 });
      await sendInterval();

      expect(call?.trace).toEqual({ traceId: C.SERVER_TRACE_ID, spanId: recordsOfType(SPAN_TYPES.HTTP_CALL)[0].id });
    });

    it('puts a request made inside a click under that click', async () => {
      await startTraced();

      click();
      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      expect(recordsOfType(SPAN_TYPES.HTTP_CALL)[0].parentId).toBe(recordsOfType(SPAN_TYPES.CODED_EVENT)[0].id);
    });

    it('puts a request made after the click finished under the session root', async () => {
      await startTraced();

      click();
      await settle();
      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      expect(recordsOfType(SPAN_TYPES.HTTP_CALL)[0].parentId).toBe(rootRecord().id);
    });

    it('marks a failed request with the error type, not its message', async () => {
      await startTraced();

      tracer
        .startHttpCall('POST', C.REQUEST_PATH)
        ?.end({ statusCode: 401, error: new AuthenticationError({ message: 'token for jane@example.com expired' }) });
      await sendInterval();

      const [call] = recordsOfType(SPAN_TYPES.HTTP_CALL);
      expect(call.status).toBe('Error');
      expect(call.attributes[TRACE_ATTRIBUTES.ERROR_TYPE]).toBe('AuthenticationError');
      expect(JSON.stringify(call)).not.toContain('jane@example.com');
    });

    it('records a request once when it is ended twice', async () => {
      await startTraced();

      const call = tracer.startHttpCall('GET', C.REQUEST_PATH);
      call?.end({ statusCode: 200 });
      call?.end({ error: new Error('late') });
      await sendInterval();

      expect(recordsOfType(SPAN_TYPES.HTTP_CALL)).toHaveLength(1);
      expect(recordsOfType(SPAN_TYPES.HTTP_CALL)[0].status).toBe('Ok');
    });

    it('keeps requests made before sign-in and files them under the server trace', async () => {
      tracer.start();
      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });

      tracer.onTokenAvailable();
      await sendInterval();

      expect(recordsOfType(SPAN_TYPES.HTTP_CALL)[0].traceId).toBe(C.SERVER_TRACE_ID);
    });

    it('sends a full batch at once, without waiting for the interval', async () => {
      await startTraced();
      const before = sentRecords().length;

      for (let index = 0; index < TRACE_LIMITS.MAX_RECORDS_PER_BATCH; index++) {
        tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
      }
      await settle();

      expect(sentRecords().length).toBeGreaterThan(before);
    });
  });

  describe('job starts', () => {
    it('records a started job with its key and process', async () => {
      await startTraced();

      tracer.startJobStart({ processName: C.PROCESS_NAME, folderKey: C.FOLDER_KEY })?.end({ jobKey: C.JOB_KEY });
      await sendInterval();

      const [job] = recordsOfType(SPAN_TYPES.JOB_START);
      expect(job.name).toBe(`Start job ${C.PROCESS_NAME}`);
      expect(job.attributes).toEqual({
        [TRACE_ATTRIBUTES.JOB_KEY]: C.JOB_KEY,
        [TRACE_ATTRIBUTES.JOB_PROCESS_NAME]: C.PROCESS_NAME,
        [TRACE_ATTRIBUTES.JOB_FOLDER_KEY]: C.FOLDER_KEY,
      });
    });

    it('keeps a job start under the click that asked for it, however long the start takes', async () => {
      await startTraced();

      click();
      const jobStart = tracer.startJobStart({ processName: C.PROCESS_NAME });
      await settle();
      jobStart?.end({ jobKey: C.JOB_KEY });
      await sendInterval();

      expect(recordsOfType(SPAN_TYPES.JOB_START)[0].parentId).toBe(recordsOfType(SPAN_TYPES.CODED_EVENT)[0].id);
    });

    it('marks a job start that failed', async () => {
      await startTraced();

      tracer.startJobStart({ processName: C.PROCESS_NAME })?.end({ error: new TypeError('Failed to fetch') });
      await sendInterval();

      const [job] = recordsOfType(SPAN_TYPES.JOB_START);
      expect(job.status).toBe('Error');
      expect(job.attributes[TRACE_ATTRIBUTES.ERROR_TYPE]).toBe('TypeError');
    });
  });

  describe('hidden page and close', () => {
    it('sends what waits as soon as the page is hidden, with keepalive', async () => {
      await startTraced();

      page.visibilityState = 'hidden';
      page.dispatchEvent(new Event('visibilitychange'));
      await settle();

      const events = recordsOfType(SPAN_TYPES.APP_LIFECYCLE).map((span) => span.attributes[TRACE_ATTRIBUTES.LIFECYCLE_EVENT]);
      expect(events).toContain(LIFECYCLE_EVENTS.HIDDEN);
      expect(lastSpanRequest().keepalive).toBe(true);
    });

    it('records that the page came back', async () => {
      await startTraced();

      page.dispatchEvent(new Event('visibilitychange'));
      await sendInterval();

      const events = recordsOfType(SPAN_TYPES.APP_LIFECYCLE).map((span) => span.attributes[TRACE_ATTRIBUTES.LIFECYCLE_EVENT]);
      expect(events).toContain(LIFECYCLE_EVENTS.RESUMED);
    });

    it('closes the session with the root end time and "App closed" when the page goes away', async () => {
      await startTraced();
      await vi.advanceTimersByTimeAsync(60_000);

      windowTarget.dispatchEvent(new Event('pagehide'));

      const root = rootRecord();
      expect(lastSpanRequest().keepalive).toBe(true);
      expect(root.attributes[TRACE_ATTRIBUTES.SESSION_STATUS]).toBe(SESSION_STATUS.CLOSED);
      expect(Date.parse(root.endTime)).toBeGreaterThan(Date.parse(root.startTime));
      expect(recordsOfType(SPAN_TYPES.APP_LIFECYCLE).at(-1)).toMatchObject({
        parentId: root.id,
        attributes: { [TRACE_ATTRIBUTES.LIFECYCLE_EVENT]: LIFECYCLE_EVENTS.CLOSED },
      });
    });
  });

  describe('failure isolation', () => {
    it('does not throw into the app when the server cannot be reached', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
      await startTraced();

      expect(() => {
        click();
        tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
        tracer.startJobStart({})?.end();
        windowTarget.dispatchEvent(new Event('pagehide'));
      }).not.toThrow();
      await sendInterval();
    });

    it('stops listening to the page after shutdown', async () => {
      await startTraced();
      await tracer.shutdown();
      const sent = fetchMock.mock.calls.length;

      click();
      windowTarget.dispatchEvent(new Event('pagehide'));
      await sendInterval();

      expect(fetchMock.mock.calls.length).toBe(sent);
    });
  });
});
