import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The suite runs in Node and stubs the page per test, so the tracer is told it is in a browser here.
vi.mock('@/utils/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/platform')>()),
  isBrowser: true,
}));
import * as spanSdk from '@opentelemetry/sdk-trace';
import { createSessionTrace } from '@/core/context/session-trace';
import { SPAN_TRACE_ATTRIBUTE, SpanType, TRACE_ATTRIBUTES, TRACE_LIMITS, TRACE_RETRY } from '@/core/tracing/constants';
import { BrowserSessionTracer } from '@/core/tracing/session-tracer';
import type { SpanRecord, TracedCall } from '@/core/tracing/types';
import { TRACE_SWITCH_TEST_CONSTANTS as C } from '@tests/utils/constants/trace-switch';

/** A page to listen to: `document` and `window` as plain event targets. */
class FakePage extends EventTarget {
  visibilityState: 'visible' | 'hidden' = 'visible';
}

const button = { tagName: 'BUTTON', id: C.BUTTON_ID, getAttribute: () => null };
const TRACES = [
  { traceId: C.FIRST_TRACE_ID, sessionToken: C.FIRST_SESSION_TOKEN },
  { traceId: C.SECOND_TRACE_ID, sessionToken: C.SECOND_SESSION_TOKEN },
  { traceId: C.THIRD_TRACE_ID, sessionToken: C.THIRD_SESSION_TOKEN },
];
/** The root, "App opened" and two calls fill a trace. */
const RECORDS_PER_TRACE = 4;

describe('BrowserSessionTracer at a trace switch', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let page: FakePage;
  let tracer: BrowserSessionTracer;

  const sent = (): SpanRecord[] =>
    fetchMock.mock.calls
      .filter(([url]) => url === C.SPANS_URL)
      .flatMap(([, init]) => JSON.parse((init as RequestInit).body as string) as SpanRecord[]);
  const sentIn = (traceId: string): SpanRecord[] => sent().filter((span) => span.traceId === traceId);
  /** The record of a call, found by the span id its request named. */
  const recordOf = (call: TracedCall): SpanRecord => sent().find((span) => span.id === call.trace.spanId)!;
  const createTracer = (maxRecordsPerTrace?: number): BrowserSessionTracer =>
    new BrowserSessionTracer({
      sdk: spanSdk,
      session: createSessionTrace(),
      appsBaseUrl: C.APPS_BASE_URL,
      getToken: () => Promise.resolve(C.USER_TOKEN),
      maxRecordsPerTrace,
      sdkVersion: C.SDK_VERSION,
    });
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const sendInterval = () => vi.advanceTimersByTimeAsync(TRACE_LIMITS.SEND_INTERVAL_MS);
  const click = (): void => {
    const event = new Event('click');
    Object.defineProperty(event, 'target', { value: button });
    page.dispatchEvent(event);
  };
  const call = (): TracedCall => tracer.startHttpCall('GET', C.REQUEST_PATH)!;
  /** A call that has already been answered. */
  const finishedCall = (): TracedCall => {
    const done = call();
    done.end({ statusCode: 200 });
    return done;
  };
  const startTraced = async (): Promise<void> => {
    tracer.start();
    tracer.onTokenAvailable();
    await settle();
  };
  /** Records what fills the first trace: the root and "App opened" are in it already. */
  const fillFirstTrace = async (): Promise<void> => {
    finishedCall();
    finishedCall();
    await sendInterval();
  };
  /** Records one more call than the full trace takes, so the session moves to the second trace. */
  const overflow = async (): Promise<void> => {
    finishedCall();
    await sendInterval();
  };
  const moveToSecondTrace = async (): Promise<void> => {
    await fillFirstTrace();
    await overflow();
  };
  /** Every record's parent is the root or another record of the same trace. */
  const orphans = (): SpanRecord[] =>
    sent().filter(
      (span) => span.parentId !== undefined && !sent().some((parent) => parent.id === span.parentId && parent.traceId === span.traceId)
    );

  beforeEach(() => {
    vi.useFakeTimers();
    page = new FakePage();
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('location', { pathname: C.PAGE_PATH });
    let issued = 0;
    fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url === C.SESSIONS_URL
          ? new Response(JSON.stringify(TRACES[Math.min(issued++, TRACES.length - 1)]))
          : new Response(JSON.stringify({ accepted: 1 }), { status: 202 })
      )
    );
    vi.stubGlobal('fetch', fetchMock);
    tracer = createTracer(RECORDS_PER_TRACE);
  });

  afterEach(async () => {
    await tracer.shutdown();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('when a trace fills up', () => {
    it('files a call that was in flight in the trace its request named', async () => {
      await startTraced();
      const inFlight = call();
      expect(inFlight.trace.traceId).toBe(C.FIRST_TRACE_ID);

      await moveToSecondTrace();
      const after = finishedCall();
      inFlight.end({ statusCode: 200 });
      await sendInterval();

      expect(after.trace.traceId).toBe(C.SECOND_TRACE_ID);
      expect(recordOf(after).traceId).toBe(C.SECOND_TRACE_ID);
      expect(recordOf(inFlight).traceId).toBe(C.FIRST_TRACE_ID);
      expect(recordOf(inFlight).attributes).not.toHaveProperty(TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID);
      expect(orphans()).toEqual([]);
    });

    it('ends the full trace only after the call that was in flight is filed in it', async () => {
      await startTraced();
      const inFlight = call();
      await moveToSecondTrace();
      const rootId = sentIn(C.FIRST_TRACE_ID)[0].id;
      expect(sentIn(C.FIRST_TRACE_ID).filter((span) => span.id === rootId)).toHaveLength(1);

      inFlight.end({ statusCode: 200 });
      await sendInterval();

      const inFirst = sentIn(C.FIRST_TRACE_ID);
      expect(inFirst.at(-1)!.id).toBe(rootId);
      expect(inFirst.at(-1)!.status).toBe('Ok');
      expect(inFirst.at(-1)!.attributes[TRACE_ATTRIBUTES.SESSION_TRACE_SEQUENCE]).toBe(1);
      expect(inFirst.at(-2)!.id).toBe(inFlight.trace.spanId);
    });

    it('links the new trace to the full one', async () => {
      await startTraced();
      await moveToSecondTrace();

      const root = sentIn(C.SECOND_TRACE_ID).find((span) => span.spanType === SpanType.APP_SESSION)!;
      expect(root.status).toBe('Running');
      expect(root.attributes[TRACE_ATTRIBUTES.SESSION_TRACE_SEQUENCE]).toBe(2);
      expect(root.attributes[TRACE_ATTRIBUTES.SESSION_PREVIOUS_TRACE_ID]).toBe(C.FIRST_TRACE_ID);
    });

    it('keeps a click that is still open, and the calls it makes later, in the trace the click started in', async () => {
      await startTraced();
      await fillFirstTrace();
      click();
      const first = call();
      await settle();
      await overflow();

      // The answer opens the click again for the code that waited on it.
      first.end({ statusCode: 200 });
      const underClick = tracer.traceContext()!;
      const second = finishedCall();
      await settle();
      await sendInterval();

      expect(underClick.traceId).toBe(C.FIRST_TRACE_ID);
      expect(second.trace.traceId).toBe(C.FIRST_TRACE_ID);
      const clickRecord = sent().find((span) => span.spanType === SpanType.CODED_EVENT)!;
      expect(clickRecord.traceId).toBe(C.FIRST_TRACE_ID);
      expect(recordOf(first)).toMatchObject({ traceId: C.FIRST_TRACE_ID, parentId: clickRecord.id });
      expect(recordOf(second)).toMatchObject({ traceId: C.FIRST_TRACE_ID, parentId: clickRecord.id });
      expect(orphans()).toEqual([]);
    });

    it('files the next click in the new trace', async () => {
      await startTraced();
      await moveToSecondTrace();

      click();
      const underNewClick = finishedCall();
      await settle();
      await sendInterval();

      expect(underNewClick.trace.traceId).toBe(C.SECOND_TRACE_ID);
      const clickRecord = sent().find((span) => span.spanType === SpanType.CODED_EVENT)!;
      expect(clickRecord.traceId).toBe(C.SECOND_TRACE_ID);
      expect(recordOf(underNewClick).parentId).toBe(clickRecord.id);
    });

    it('names one trace on a job start: in the start request, in its record and in the call that starts it', async () => {
      await startTraced();
      await fillFirstTrace();
      click();
      const first = call();
      await settle();
      await overflow();
      first.end({ statusCode: 200 });

      const startInfoTrace = tracer.traceContext()!;
      const jobStart = tracer.startJobStart({ processName: C.PROCESS_NAME })!;
      const startRequest = finishedCall();
      jobStart.end({});
      await settle();
      await sendInterval();

      const jobRecord = sent().find((span) => span.spanType === SpanType.JOB_START)!;
      expect(startInfoTrace.traceId).toBe(C.FIRST_TRACE_ID);
      expect(startRequest.trace.traceId).toBe(C.FIRST_TRACE_ID);
      expect(jobRecord.traceId).toBe(C.FIRST_TRACE_ID);
      // The job's own spans are filed under the span the start request named, which is in that trace.
      expect(sentIn(C.FIRST_TRACE_ID).map((span) => span.id)).toContain(startInfoTrace.spanId);
    });

    it('never sends the attribute that carries a record\'s trace inside the tracer', async () => {
      await startTraced();
      await moveToSecondTrace();

      expect(sent().length).toBeGreaterThan(RECORDS_PER_TRACE);
      for (const span of sent()) expect(span.attributes).not.toHaveProperty(SPAN_TRACE_ATTRIBUTE);
    });
  });

  describe('when the server no longer accepts the trace session', () => {
    // No trace fills up here: the tracer's own record limit applies.
    beforeEach(async () => {
      await tracer.shutdown();
      tracer = createTracer();
    });

    /** The next send is refused, and the session carries on in the second trace. */
    const moveAfterRefusal = async (): Promise<void> => {
      fetchMock.mockImplementationOnce(() => Promise.resolve(new Response(null, { status: 401 })));
      finishedCall();
      await sendInterval();
      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);
    };

    it('files a call that was in flight in the new trace, and says which trace its request named', async () => {
      await startTraced();
      const inFlight = call();

      await moveAfterRefusal();
      inFlight.end({ statusCode: 200 });
      await sendInterval();

      expect(inFlight.trace.traceId).toBe(C.FIRST_TRACE_ID);
      expect(recordOf(inFlight).traceId).toBe(C.SECOND_TRACE_ID);
      expect(recordOf(inFlight).attributes[TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID]).toBe(C.FIRST_TRACE_ID);
      expect(orphans()).toEqual([]);
    });

    it('moves a click that is still open to the new trace, with the calls it makes later', async () => {
      await startTraced();
      click();
      const first = call();
      await settle();
      await moveAfterRefusal();

      first.end({ statusCode: 200 });
      const second = finishedCall();
      await settle();
      await sendInterval();

      expect(second.trace.traceId).toBe(C.SECOND_TRACE_ID);
      const clickRecord = sent().find((span) => span.spanType === SpanType.CODED_EVENT)!;
      expect(clickRecord.traceId).toBe(C.SECOND_TRACE_ID);
      expect(clickRecord.attributes[TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID]).toBe(C.FIRST_TRACE_ID);
      expect(recordOf(second)).toMatchObject({ traceId: C.SECOND_TRACE_ID, parentId: clickRecord.id });
      expect(recordOf(second).attributes).not.toHaveProperty(TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID);
      expect(orphans()).toEqual([]);
    });

    it('does not mark a call that started in the new trace', async () => {
      await startTraced();
      await moveAfterRefusal();

      const after = finishedCall();
      await sendInterval();

      expect(after.trace.traceId).toBe(C.SECOND_TRACE_ID);
      expect(recordOf(after).attributes).not.toHaveProperty(TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID);
    });
  });
});
