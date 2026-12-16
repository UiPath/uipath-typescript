import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The suite runs in Node and stubs the page per test, so whether the tracer is in a browser is set here.
const platform = vi.hoisted(() => ({ isBrowser: true }));
vi.mock('@/utils/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/platform')>()),
  get isBrowser() {
    return platform.isBrowser;
  },
}));
import * as spanSdk from '@opentelemetry/sdk-trace';
import { createSessionTrace, type SessionTrace } from '@/core/context/session-trace';
import {
  LifecycleEvent,
  SessionStatus,
  SpanType,
  TRACE_ATTRIBUTES,
  TRACE_LIMITS,
  TRACE_RETRY,
} from '@/core/tracing/constants';
import { BrowserSessionTracer } from '@/core/tracing/session-tracer';
import type { SpanRecord } from '@/core/tracing/types';
import { AuthenticationError } from '@/core/errors';
import { SESSION_TRACER_TEST_CONSTANTS as C, SPAN_ID_REGEX, TRACE_CONTEXT_TEST_CONSTANTS } from '@tests/utils/constants/tracing';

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
  const rootRecord = (): SpanRecord => recordsOfType(SpanType.APP_SESSION).at(-1)!;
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
    platform.isBrowser = true;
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
      expect(root.status).toBe('Running');
      expect(root).not.toHaveProperty('endTime');
      expect(root.attributes).toMatchObject({
        [TRACE_ATTRIBUTES.SESSION_STATUS]: SessionStatus.RUNNING,
        [TRACE_ATTRIBUTES.SESSION_ENTRY_PATH]: C.PAGE_ROUTE,
        [TRACE_ATTRIBUTES.SDK_VERSION]: C.SDK_VERSION,
      });
    });

    it('numbers the trace and, after the trace session ended, names the trace before it', async () => {
      await startTraced();
      expect(rootRecord().attributes[TRACE_ATTRIBUTES.SESSION_TRACE_SEQUENCE]).toBe(1);
      expect(rootRecord().attributes).not.toHaveProperty(TRACE_ATTRIBUTES.SESSION_PREVIOUS_TRACE_ID);

      fetchMock.mockImplementationOnce(() => Promise.resolve(new Response(null, { status: 401 })));
      fetchMock.mockImplementationOnce(() =>
        Promise.resolve(new Response(JSON.stringify({ traceId: C.OTHER_SERVER_TRACE_ID, sessionToken: C.SESSION_TOKEN })))
      );
      await sendInterval();
      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);

      const root = rootRecord();
      expect(root.traceId).toBe(C.OTHER_SERVER_TRACE_ID);
      expect(root.status).toBe('Running');
      expect(root.attributes).toMatchObject({
        [TRACE_ATTRIBUTES.SESSION_TRACE_SEQUENCE]: 2,
        [TRACE_ATTRIBUTES.SESSION_PREVIOUS_TRACE_ID]: C.SERVER_TRACE_ID,
      });
    });

    it('records that the app opened, under the root', async () => {
      await startTraced();
      await sendInterval();

      const [opened] = recordsOfType(SpanType.APP_LIFECYCLE);
      expect(opened.parentId).toBe(rootRecord().id);
      expect(opened.attributes).toMatchObject({
        [TRACE_ATTRIBUTES.LIFECYCLE_EVENT]: LifecycleEvent.OPENED,
        [TRACE_ATTRIBUTES.PAGE_PATH]: C.PAGE_ROUTE,
      });
    });

    it('does nothing when started outside a browser', async () => {
      platform.isBrowser = false;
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

    it('names the app on the trace context once the server has said which app the trace belongs to', async () => {
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve(
          url === C.SESSIONS_URL
            ? new Response(
                JSON.stringify({
                  traceId: C.SERVER_TRACE_ID,
                  sessionToken: C.SESSION_TOKEN,
                  appId: TRACE_CONTEXT_TEST_CONSTANTS.APP_ID,
                  appVersion: TRACE_CONTEXT_TEST_CONSTANTS.APP_VERSION,
                })
              )
            : new Response(JSON.stringify({ accepted: 1 }), { status: 202 })
        )
      );

      await startTraced();

      expect(tracer.traceContext()?.baggage).toBe(TRACE_CONTEXT_TEST_CONSTANTS.BAGGAGE);
      expect(tracer.startHttpCall('GET', C.REQUEST_PATH)?.trace.baggage).toBe(TRACE_CONTEXT_TEST_CONSTANTS.BAGGAGE);
    });

    it('names no app when the server sent an app id that is not a UUID', async () => {
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve(
          url === C.SESSIONS_URL
            ? new Response(JSON.stringify({ traceId: C.SERVER_TRACE_ID, sessionToken: C.SESSION_TOKEN, appId: 'my-app' }))
            : new Response(JSON.stringify({ accepted: 1 }), { status: 202 })
        )
      );

      await startTraced();

      expect(tracer.traceContext()).toEqual({ traceId: C.SERVER_TRACE_ID, spanId: rootRecord().id });
    });

    it('reports the click while it runs, and the root again after it', async () => {
      await startTraced();

      click();
      const during = tracer.traceContext();
      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await settle();
      const after = tracer.traceContext();
      await sendInterval();

      const [clicked] = recordsOfType(SpanType.CODED_EVENT);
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
      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      const [clicked] = recordsOfType(SpanType.CODED_EVENT);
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
      tracer.startHttpCall('POST', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      expect(recordsOfType(SpanType.CODED_EVENT)[0].attributes[TRACE_ATTRIBUTES.EVENT_NAME]).toBe('submit');
    });

    it('records nothing for a click that led to no SDK call', async () => {
      await startTraced();

      click();
      await sendInterval();

      expect(recordsOfType(SpanType.CODED_EVENT)).toEqual([]);
    });
  });

  describe('choices', () => {
    it('records the change of a select by the control it came from, never what was picked', async () => {
      await startTraced();
      const select = { tagName: 'SELECT', id: C.SELECT_ID, value: C.PRIVATE_QUERY_VALUE, getAttribute: () => null };
      const event = new Event('change');
      Object.defineProperty(event, 'target', { value: select });

      page.dispatchEvent(event);
      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      const [changed] = recordsOfType(SpanType.CODED_EVENT);
      expect(changed.name).toBe(`change select#${C.SELECT_ID}`);
      expect(JSON.stringify(changed)).not.toContain(C.PRIVATE_QUERY_VALUE);
    });
  });

  describe('page changes', () => {
    let address: { pathname: string; search?: string; hash?: string };
    let history: { pushState: History['pushState']; replaceState: History['replaceState'] };
    const pushState = vi.fn();
    const replaceState = vi.fn();
    /** Moves the app the way a router does. */
    const goTo = (next: typeof address): void => {
      Object.assign(address, { search: '', hash: '' }, next);
      history.pushState(null, '', next.pathname);
    };
    const navigations = (): SpanRecord[] =>
      recordsOfType(SpanType.APP_LIFECYCLE).filter(
        (span) => span.attributes[TRACE_ATTRIBUTES.LIFECYCLE_EVENT] === LifecycleEvent.NAVIGATED
      );

    beforeEach(() => {
      address = { pathname: C.PAGE_PATH };
      vi.stubGlobal('location', address);
      history = { pushState, replaceState };
      Object.assign(windowTarget, { history });
    });

    afterEach(() => {
      pushState.mockReset();
      replaceState.mockReset();
    });

    it('records a move to another page under the session, with where it came from', async () => {
      await startTraced();

      goTo({ pathname: C.OTHER_PAGE_PATH });
      await sendInterval();

      const [navigated] = navigations();
      expect(navigated.name).toBe(`App ${LifecycleEvent.NAVIGATED} ${C.OTHER_PAGE_ROUTE}`);
      expect(navigated.parentId).toBe(rootRecord().id);
      expect(navigated.attributes).toEqual({
        [TRACE_ATTRIBUTES.LIFECYCLE_EVENT]: LifecycleEvent.NAVIGATED,
        [TRACE_ATTRIBUTES.PAGE_PATH]: C.OTHER_PAGE_ROUTE,
        [TRACE_ATTRIBUTES.PAGE_PREVIOUS_PATH]: C.PAGE_ROUTE,
      });
      expect(pushState).toHaveBeenCalledTimes(1);
    });

    it('records a move between two pages of the same route', async () => {
      await startTraced();

      goTo({ pathname: C.SAME_ROUTE_PAGE_PATH });
      await sendInterval();

      expect(navigations()).toHaveLength(1);
    });

    it('records a move made with the back button', async () => {
      await startTraced();

      address.pathname = C.OTHER_PAGE_PATH;
      windowTarget.dispatchEvent(new Event('popstate'));
      await sendInterval();

      expect(navigations()).toHaveLength(1);
    });

    it('records a move between routes kept in the hash, once', async () => {
      address.hash = C.HASH_PATH;
      await startTraced();

      address.hash = C.OTHER_HASH_PATH;
      windowTarget.dispatchEvent(new Event('popstate'));
      windowTarget.dispatchEvent(new Event('hashchange'));
      await sendInterval();

      expect(navigations()).toHaveLength(1);
    });

    it('records nothing when only the query or a plain hash changes', async () => {
      await startTraced();

      goTo({ pathname: C.PAGE_PATH, search: `?${C.KEPT_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}`, hash: '#top' });
      await sendInterval();

      expect(navigations()).toEqual([]);
    });

    it('puts the move under the click that caused it, and records that click though it made no SDK call', async () => {
      await startTraced();

      click();
      goTo({ pathname: C.OTHER_PAGE_PATH });
      await sendInterval();

      const [clicked] = recordsOfType(SpanType.CODED_EVENT);
      expect(clicked.name).toBe(`click button#${C.BUTTON_ID}`);
      expect(navigations()[0].parentId).toBe(clicked.id);
    });

    it('keeps a listed query parameter on recorded page paths and drops the others', async () => {
      await tracer.shutdown();
      tracer = new BrowserSessionTracer({
        sdk: spanSdk,
        session,
        appsBaseUrl: C.APPS_BASE_URL,
        getToken: () => Promise.resolve(C.USER_TOKEN),
        keptQueryParams: [C.KEPT_QUERY_PARAM],
        sdkVersion: C.SDK_VERSION,
      });
      await startTraced();

      goTo({
        pathname: C.OTHER_PAGE_PATH,
        search: `?${C.KEPT_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}&${C.UNLISTED_QUERY_PARAM}=${encodeURIComponent(C.PRIVATE_QUERY_VALUE)}`,
      });
      await sendInterval();

      expect(navigations()[0].attributes[TRACE_ATTRIBUTES.PAGE_PATH]).toBe(
        `${C.OTHER_PAGE_ROUTE}?${C.KEPT_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}`
      );
      expect(JSON.stringify(sentRecords())).not.toContain(C.UNLISTED_QUERY_PARAM);
    });

    it('drops the query from page paths when the app listed no parameter', async () => {
      address.search = `?${C.KEPT_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}`;
      await startTraced();

      expect(rootRecord().attributes[TRACE_ATTRIBUTES.SESSION_ENTRY_PATH]).toBe(C.PAGE_ROUTE);
    });

    it.each([
      ['shutdown', () => tracer.shutdown()],
      ['the page going away', () => Promise.resolve(windowTarget.dispatchEvent(new Event('pagehide')))],
    ])('puts the history methods back on %s and records no later move', async (_label, stop) => {
      await startTraced();
      expect(history.pushState).not.toBe(pushState);

      await stop();
      goTo({ pathname: C.OTHER_PAGE_PATH });
      await sendInterval();

      expect(history.pushState).toBe(pushState);
      expect(history.replaceState).toBe(replaceState);
      expect(navigations()).toEqual([]);
    });

    it('stops listening and puts the history methods back once the server refuses the session', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

      await startTraced();
      click();
      goTo({ pathname: C.OTHER_PAGE_PATH });
      await sendInterval();

      expect(history.pushState).toBe(pushState);
      expect(history.replaceState).toBe(replaceState);
      expect(tracer.startHttpCall('GET', C.REQUEST_PATH)).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('HTTP calls', () => {
    it('records a request by its method and route, never its ids', async () => {
      await startTraced();

      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      const [call] = recordsOfType(SpanType.HTTP_CALL);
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

      expect(call?.trace).toEqual({ traceId: C.SERVER_TRACE_ID, spanId: recordsOfType(SpanType.HTTP_CALL)[0].id });
    });

    it('puts a request made inside a click under that click', async () => {
      await startTraced();

      click();
      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      expect(recordsOfType(SpanType.HTTP_CALL)[0].parentId).toBe(recordsOfType(SpanType.CODED_EVENT)[0].id);
    });

    it('puts a request made after the click finished under the session root', async () => {
      await startTraced();

      click();
      await settle();
      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      expect(recordsOfType(SpanType.HTTP_CALL)[0].parentId).toBe(rootRecord().id);
    });

    it('marks a failed request with an error object of its type and HTTP status, never the error message', async () => {
      await startTraced();

      tracer
        .startHttpCall('POST', C.REQUEST_PATH)
        ?.end({ statusCode: 401, error: new AuthenticationError({ message: C.PRIVATE_ERROR_MESSAGE }) });
      await sendInterval();

      const [call] = recordsOfType(SpanType.HTTP_CALL);
      expect(call.status).toBe('Error');
      expect(call.attributes).toEqual({
        [TRACE_ATTRIBUTES.HTTP_METHOD]: 'POST',
        [TRACE_ATTRIBUTES.HTTP_ROUTE]: C.REQUEST_ROUTE,
        [TRACE_ATTRIBUTES.HTTP_STATUS_CODE]: 401,
        error: { type: 'AuthenticationError', message: 'HTTP 401' },
      });
      expect(JSON.stringify(call)).not.toContain(C.PRIVATE_ERROR_MESSAGE);
    });

    it('names the error class as the message when the request got no HTTP status', async () => {
      await startTraced();

      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ error: new TypeError(C.PRIVATE_ERROR_MESSAGE) });
      await sendInterval();

      const [call] = recordsOfType(SpanType.HTTP_CALL);
      expect(call.attributes.error).toEqual({ type: 'TypeError', message: 'TypeError' });
      expect(JSON.stringify(call)).not.toContain(C.PRIVATE_ERROR_MESSAGE);
    });

    it('records a request once when it is ended twice', async () => {
      await startTraced();

      const call = tracer.startHttpCall('GET', C.REQUEST_PATH);
      call?.end({ statusCode: 200 });
      call?.end({ error: new Error('late') });
      await sendInterval();

      expect(recordsOfType(SpanType.HTTP_CALL)).toHaveLength(1);
      expect(recordsOfType(SpanType.HTTP_CALL)[0].status).toBe('Ok');
    });

    it('keeps requests made before sign-in and files them under the server trace', async () => {
      tracer.start();
      tracer.startHttpCall('GET', C.REQUEST_PATH)?.end({ statusCode: 200 });

      tracer.onTokenAvailable();
      await sendInterval();

      expect(recordsOfType(SpanType.HTTP_CALL)[0].traceId).toBe(C.SERVER_TRACE_ID);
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

      const [job] = recordsOfType(SpanType.JOB_START);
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

      expect(recordsOfType(SpanType.JOB_START)[0].parentId).toBe(recordsOfType(SpanType.CODED_EVENT)[0].id);
    });

    it('marks a job start that failed', async () => {
      await startTraced();

      tracer.startJobStart({ processName: C.PROCESS_NAME })?.end({ error: new TypeError('Failed to fetch') });
      await sendInterval();

      const [job] = recordsOfType(SpanType.JOB_START);
      expect(job.status).toBe('Error');
      expect(job.attributes.error).toEqual({ type: 'TypeError', message: 'TypeError' });
      // The flat span attribute is nested into the object, not sent alongside it.
      expect(Object.keys(job.attributes)).not.toContain(TRACE_ATTRIBUTES.ERROR_TYPE);
    });
  });

  describe('the click window across awaited calls', () => {
    const clickId = () => recordsOfType(SpanType.CODED_EVENT)[0].id;

    it('keeps a call made after an awaited SDK call under the click', async () => {
      await startTraced();

      click();
      const insert = tracer.startHttpCall('POST', C.REQUEST_PATH);
      await settle();
      insert?.end({ statusCode: 200 });
      // The handler's code after `await insert` runs now, before the next task.
      const jobStart = tracer.startJobStart({ processName: C.PROCESS_NAME });
      const post = tracer.startHttpCall('POST', C.REQUEST_PATH);
      await settle();
      post?.end({ statusCode: 200 });
      jobStart?.end({ jobKey: C.JOB_KEY });
      await sendInterval();

      expect(recordsOfType(SpanType.HTTP_CALL).map((call) => call.parentId)).toEqual([clickId(), clickId()]);
      expect(recordsOfType(SpanType.JOB_START)[0].parentId).toBe(clickId());
    });

    it('keeps the call that follows a parallel batch of SDK calls under the click', async () => {
      await startTraced();

      click();
      const first = tracer.startHttpCall('GET', C.REQUEST_PATH);
      const second = tracer.startHttpCall('GET', C.REQUEST_PATH);
      await settle();
      first?.end({ statusCode: 200 });
      await settle();
      second?.end({ statusCode: 200 });
      // Promise.all resolves once both have: its continuation runs now.
      tracer.startHttpCall('POST', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      expect(recordsOfType(SpanType.HTTP_CALL).map((call) => call.parentId)).toEqual([clickId(), clickId(), clickId()]);
    });

    it('puts a call made after a wait the SDK did not make under the session root', async () => {
      await startTraced();

      click();
      const insert = tracer.startHttpCall('POST', C.REQUEST_PATH);
      await settle();
      insert?.end({ statusCode: 200 });
      // A timer, a dialog or the app's own fetch: the code runs a task later.
      await settle();
      tracer.startHttpCall('POST', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      expect(recordsOfType(SpanType.HTTP_CALL).map((call) => call.parentId)).toEqual([clickId(), rootRecord().id]);
    });

    it('ends the click record once its last call has settled, so it spans the whole chain', async () => {
      await startTraced();

      click();
      const insert = tracer.startHttpCall('POST', C.REQUEST_PATH);
      await vi.advanceTimersByTimeAsync(2_000);
      insert?.end({ statusCode: 200 });
      await sendInterval();

      const [clicked] = recordsOfType(SpanType.CODED_EVENT);
      expect(Date.parse(clicked.endTime) - Date.parse(clicked.startTime)).toBeGreaterThanOrEqual(2_000);
    });

    it('closes a click after the cap, however long its call takes', async () => {
      await startTraced();

      click();
      const slow = tracer.startHttpCall('POST', C.REQUEST_PATH);
      await vi.advanceTimersByTimeAsync(TRACE_LIMITS.CLICK_MAX_ACTIVE_MS);
      const during = tracer.traceContext();
      slow?.end({ statusCode: 200 });
      tracer.startHttpCall('POST', C.REQUEST_PATH)?.end({ statusCode: 200 });
      await sendInterval();

      expect(during).toEqual({ traceId: C.SERVER_TRACE_ID, spanId: rootRecord().id });
      expect(recordsOfType(SpanType.CODED_EVENT)).toHaveLength(1);
      expect(recordsOfType(SpanType.HTTP_CALL)[1].parentId).toBe(rootRecord().id);
    });

    it('reports the session root while the click waits on a call, and the click again when the call settles', async () => {
      await startTraced();

      click();
      const insert = tracer.startHttpCall('POST', C.REQUEST_PATH);
      await settle();
      const waiting = tracer.traceContext();
      insert?.end({ statusCode: 200 });
      const continuing = tracer.traceContext();
      await sendInterval();

      expect(waiting).toEqual({ traceId: C.SERVER_TRACE_ID, spanId: rootRecord().id });
      expect(continuing).toEqual({ traceId: C.SERVER_TRACE_ID, spanId: clickId() });
    });
  });

  describe('hidden page and close', () => {
    it('sends what waits as soon as the page is hidden, with keepalive', async () => {
      await startTraced();

      page.visibilityState = 'hidden';
      page.dispatchEvent(new Event('visibilitychange'));
      await settle();

      const events = recordsOfType(SpanType.APP_LIFECYCLE).map((span) => span.attributes[TRACE_ATTRIBUTES.LIFECYCLE_EVENT]);
      expect(events).toContain(LifecycleEvent.HIDDEN);
      expect(lastSpanRequest().keepalive).toBe(true);
    });

    it('records that the page came back', async () => {
      await startTraced();

      page.dispatchEvent(new Event('visibilitychange'));
      await sendInterval();

      const events = recordsOfType(SpanType.APP_LIFECYCLE).map((span) => span.attributes[TRACE_ATTRIBUTES.LIFECYCLE_EVENT]);
      expect(events).toContain(LifecycleEvent.RESUMED);
    });

    it('records nothing once the page has gone away, not even the hidden state the browser reports next', async () => {
      await startTraced();

      windowTarget.dispatchEvent(new Event('pagehide'));
      const requests = fetchMock.mock.calls.length;
      page.visibilityState = 'hidden';
      page.dispatchEvent(new Event('visibilitychange'));
      const call = tracer.startHttpCall('GET', C.REQUEST_PATH);
      const job = tracer.startJobStart({});
      click();
      await sendInterval();

      const events = recordsOfType(SpanType.APP_LIFECYCLE).map((span) => span.attributes[TRACE_ATTRIBUTES.LIFECYCLE_EVENT]);
      expect(events).not.toContain(LifecycleEvent.HIDDEN);
      expect(call).toBeUndefined();
      expect(job).toBeUndefined();
      expect(fetchMock.mock.calls.length).toBe(requests);
    });

    it('closes the session once, however often the page reports going away', async () => {
      await startTraced();

      windowTarget.dispatchEvent(new Event('pagehide'));
      const requests = fetchMock.mock.calls.length;
      windowTarget.dispatchEvent(new Event('pagehide'));

      expect(fetchMock.mock.calls.length).toBe(requests);
      expect(recordsOfType(SpanType.APP_SESSION).filter((root) => root.attributes[TRACE_ATTRIBUTES.SESSION_STATUS] === SessionStatus.CLOSED)).toHaveLength(1);
    });

    it('closes the session with the root end time and "App closed" when the page goes away', async () => {
      await startTraced();
      await vi.advanceTimersByTimeAsync(60_000);

      windowTarget.dispatchEvent(new Event('pagehide'));

      const root = rootRecord();
      expect(lastSpanRequest().keepalive).toBe(true);
      expect(root.attributes[TRACE_ATTRIBUTES.SESSION_STATUS]).toBe(SessionStatus.CLOSED);
      expect(root.status).toBe('Ok');
      expect(Date.parse(root.endTime!)).toBeGreaterThan(Date.parse(root.startTime));
      expect(recordsOfType(SpanType.APP_LIFECYCLE).at(-1)).toMatchObject({
        parentId: root.id,
        attributes: { [TRACE_ATTRIBUTES.LIFECYCLE_EVENT]: LifecycleEvent.CLOSED },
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
