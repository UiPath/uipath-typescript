import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { SpanType, TRACE_ATTRIBUTES, TRACE_LIMITS, TRACE_RETRY } from '@/core/tracing/constants';
import { TraceSender, type PendingRecord, type TraceLink, type TraceSenderOptions } from '@/core/tracing/trace-sender';
import type { SpanRecord } from '@/core/tracing/types';
import { UIPATH_TRACE_SESSION } from '@/utils/constants/headers';
import { TRACE_SWITCH_TEST_CONSTANTS as C } from '@tests/utils/constants/trace-switch';

function record(id: string, traceId?: string): PendingRecord {
  return {
    id,
    ...(traceId ? { traceId } : {}),
    parentId: C.ROOT_SPAN_ID,
    name: `record ${id}`,
    startTime: C.RECORD_TIME,
    endTime: C.RECORD_TIME,
    spanType: SpanType.HTTP_CALL,
    status: 'Ok',
    attributes: {},
  };
}

const TRACES = [
  { traceId: C.FIRST_TRACE_ID, sessionToken: C.FIRST_SESSION_TOKEN },
  { traceId: C.SECOND_TRACE_ID, sessionToken: C.SECOND_SESSION_TOKEN },
  { traceId: C.THIRD_TRACE_ID, sessionToken: C.THIRD_SESSION_TOKEN },
];
const accepted = (): Response => new Response(JSON.stringify({ accepted: 1 }), { status: 202 });
const refused = (status: number): Response => new Response(null, { status });

interface SentRequest {
  sessionToken: string;
  keepalive: boolean;
  records: SpanRecord[];
}

describe('TraceSender at a trace switch', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let onTraceId: Mock<NonNullable<TraceSenderOptions['onTraceId']>>;
  let onTraceRefused: Mock<NonNullable<TraceSenderOptions['onTraceRefused']>>;
  let closedLinks: TraceLink[];
  /** Records the tracer has not handed over yet, per trace. */
  let open: Record<string, number>;

  const createSender = (overrides: Partial<TraceSenderOptions> = {}): TraceSender =>
    new TraceSender({
      appsBaseUrl: C.APPS_BASE_URL,
      getToken: () => Promise.resolve(C.USER_TOKEN),
      rootRecord: () => ({ ...record(C.ROOT_SPAN_ID), parentId: undefined, spanType: SpanType.APP_SESSION }),
      closedRootRecord: (link) => {
        closedLinks.push(link);
        return { ...record(C.ROOT_SPAN_ID), parentId: undefined, name: C.CLOSED_ROOT_NAME, spanType: SpanType.APP_SESSION };
      },
      openIn: (traceId) => open[traceId] ?? 0,
      onTraceId,
      onTraceRefused,
      maxRecordsPerTrace: 2,
      ...overrides,
    });

  const spanRequests = (): SentRequest[] =>
    fetchMock.mock.calls
      .filter(([url]) => url === C.SPANS_URL)
      .map(([, init]) => {
        const request = init as RequestInit;
        return {
          sessionToken: (request.headers as Record<string, string>)[UIPATH_TRACE_SESSION],
          keepalive: request.keepalive === true,
          records: JSON.parse(request.body as string) as SpanRecord[],
        };
      });
  const sent = (): SpanRecord[] => spanRequests().flatMap((request) => request.records);
  const sentIn = (traceId: string): SpanRecord[] => sent().filter((span) => span.traceId === traceId);
  const sessionStarts = (): number => fetchMock.mock.calls.filter(([url]) => url === C.SESSIONS_URL).length;
  const settle = () => vi.advanceTimersByTimeAsync(0);
  /** Fills the first trace and makes the session leave it: the root and `a` fill it, `b` waits for the next one. */
  const leaveFirstTrace = async (sender: TraceSender): Promise<void> => {
    sender.enqueue([record('a')]);
    await settle();
    sender.enqueue([record('b')]);
    await settle();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    closedLinks = [];
    open = {};
    onTraceId = vi.fn();
    onTraceRefused = vi.fn();
    let issued = 0;
    fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url === C.SESSIONS_URL ? new Response(JSON.stringify(TRACES[Math.min(issued++, TRACES.length - 1)])) : accepted()
      )
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('a trace that is full', () => {
    it('stays the current trace until the next one exists', async () => {
      const sender = createSender();

      await leaveFirstTrace(sender);

      expect(onTraceId.mock.calls.map(([traceId]) => traceId)).toEqual([C.FIRST_TRACE_ID, C.SECOND_TRACE_ID]);
    });

    it('still takes a record that started in it, with its own trace session', async () => {
      open[C.FIRST_TRACE_ID] = 1;
      const sender = createSender();
      await leaveFirstTrace(sender);

      open[C.FIRST_TRACE_ID] = 0;
      sender.enqueue([record('late', C.FIRST_TRACE_ID)]);
      await settle();

      const late = spanRequests().find((request) => request.records.some((span) => span.id === 'late'))!;
      expect(late.sessionToken).toBe(C.FIRST_SESSION_TOKEN);
      expect(late.records.every((span) => span.traceId === C.FIRST_TRACE_ID)).toBe(true);
      expect(sent().find((span) => span.id === 'late')!.attributes).not.toHaveProperty(TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID);
      expect(sentIn(C.SECOND_TRACE_ID).map((span) => span.id)).toEqual([C.ROOT_SPAN_ID, 'b']);
      expect(sender.dropped).toBe(0);
    });

    it('is closed only once nothing that started in it is still open', async () => {
      open[C.FIRST_TRACE_ID] = 1;
      const sender = createSender();
      await leaveFirstTrace(sender);
      expect(sent().map((span) => span.name)).not.toContain(C.CLOSED_ROOT_NAME);

      open[C.FIRST_TRACE_ID] = 0;
      sender.enqueue([record('late', C.FIRST_TRACE_ID)]);
      await settle();

      const inFirst = sentIn(C.FIRST_TRACE_ID);
      expect(inFirst.map((span) => span.id)).toEqual([C.ROOT_SPAN_ID, 'a', 'late', C.ROOT_SPAN_ID]);
      expect(inFirst.at(-1)!.name).toBe(C.CLOSED_ROOT_NAME);
      expect(spanRequests().at(-1)!.sessionToken).toBe(C.FIRST_SESSION_TOKEN);
    });

    it('is closed at once when nothing that started in it is open', async () => {
      const sender = createSender();

      await leaveFirstTrace(sender);

      expect(sentIn(C.FIRST_TRACE_ID).at(-1)!.name).toBe(C.CLOSED_ROOT_NAME);
      expect(sentIn(C.SECOND_TRACE_ID).map((span) => span.id)).toEqual([C.ROOT_SPAN_ID, 'b']);
    });

    it('is closed with its own place in the session, not the next trace\'s', async () => {
      const sender = createSender();

      await leaveFirstTrace(sender);

      expect(closedLinks).toEqual([{ sequence: 1 }]);
      expect(sender.link).toEqual({ sequence: 2, previousTraceId: C.FIRST_TRACE_ID });
    });

    it('is closed after the drain time even when a record that started in it never ends', async () => {
      open[C.FIRST_TRACE_ID] = 1;
      const sender = createSender();
      await leaveFirstTrace(sender);

      await vi.advanceTimersByTimeAsync(TRACE_LIMITS.TRACE_DRAIN_MAX_MS);

      expect(sentIn(C.FIRST_TRACE_ID).at(-1)!.name).toBe(C.CLOSED_ROOT_NAME);
    });

    it('files a record in the current trace, saying where it started, once its trace is closed', async () => {
      const sender = createSender();
      await leaveFirstTrace(sender);

      sender.enqueue([record('too-late', C.FIRST_TRACE_ID)]);
      await settle();

      // The second trace is full as well by now, so the session is in its third.
      const moved = sent().find((span) => span.id === 'too-late')!;
      expect(moved.traceId).toBe(C.THIRD_TRACE_ID);
      expect(moved.attributes[TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID]).toBe(C.FIRST_TRACE_ID);
    });

    it('tries its end again after a refusal that can be retried, and keeps what waits', async () => {
      const sender = createSender();
      sender.enqueue([record('a')]);
      await settle();
      // The next trace session starts, then the end of the full trace is refused once.
      fetchMock.mockImplementationOnce(() => Promise.resolve(new Response(JSON.stringify(TRACES[1]))));
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(503)));

      sender.enqueue([record('b')]);
      await settle();
      expect(sent().map((span) => span.id)).not.toContain('b');

      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);

      expect(sentIn(C.FIRST_TRACE_ID).at(-1)!.name).toBe(C.CLOSED_ROOT_NAME);
      expect(sentIn(C.SECOND_TRACE_ID).map((span) => span.id)).toEqual([C.ROOT_SPAN_ID, 'b']);
      expect(sender.dropped).toBe(0);
    });

    it('moves its late records to the current trace when its trace session ends early', async () => {
      open[C.FIRST_TRACE_ID] = 1;
      const sender = createSender();
      await leaveFirstTrace(sender);

      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(401)));
      sender.enqueue([record('late', C.FIRST_TRACE_ID)]);
      await settle();

      expect(onTraceRefused).toHaveBeenCalledWith(C.FIRST_TRACE_ID);
      // The second trace is full as well by now, so the session is in its third.
      const moved = sent().filter((span) => span.id === 'late').at(-1)!;
      expect(moved.traceId).toBe(C.THIRD_TRACE_ID);
      expect(moved.attributes[TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID]).toBe(C.FIRST_TRACE_ID);
      expect(sender.dropped).toBe(0);
    });

    it('gets its end in a send of its own as the page closes', async () => {
      open[C.FIRST_TRACE_ID] = 1;
      const sender = createSender();
      await leaveFirstTrace(sender);
      fetchMock.mockClear();

      sender.close([record('closing')]);

      const last = spanRequests();
      expect(last.every((request) => request.keepalive)).toBe(true);
      expect(last.map((request) => request.sessionToken)).toEqual([C.SECOND_SESSION_TOKEN, C.FIRST_SESSION_TOKEN]);
      expect(last[1].records.map((span) => span.name)).toEqual([C.CLOSED_ROOT_NAME]);
      expect(last[1].records[0].traceId).toBe(C.FIRST_TRACE_ID);
    });

    it('stays the current trace, with its own link, until the next trace exists and names it', async () => {
      const sender = createSender();
      sender.enqueue([record('a')]);
      await settle();
      // The next trace session is refused with a status that can be retried, so none exists yet.
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(503)));
      sender.enqueue([record('b')]);
      await settle();

      expect(sender.link).toEqual({ sequence: 1 });

      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);

      expect(sender.link).toEqual({ sequence: 2, previousTraceId: C.FIRST_TRACE_ID });
      expect(closedLinks).toEqual([{ sequence: 1 }]);
      expect(sentIn(C.SECOND_TRACE_ID).map((span) => span.id)).toEqual([C.ROOT_SPAN_ID, 'b']);
    });

    it('takes the final records, which end it, when the page closes before the next trace exists', async () => {
      const sender = createSender();
      sender.enqueue([record('a')]);
      await settle();
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(503)));
      sender.enqueue([record('b')]);
      await settle();
      fetchMock.mockClear();

      // The tracer ends the root itself in the final records, with the link the sender gives.
      const endedRoot = { ...record(C.ROOT_SPAN_ID), parentId: undefined, name: C.CLOSED_ROOT_NAME, spanType: SpanType.APP_SESSION };
      sender.close([endedRoot, record('closing')]);

      const last = spanRequests();
      expect(last).toHaveLength(1);
      expect(last[0].keepalive).toBe(true);
      expect(last[0].sessionToken).toBe(C.FIRST_SESSION_TOKEN);
      expect(last[0].records.map((span) => span.id)).toEqual([C.ROOT_SPAN_ID, 'closing', 'b']);
      expect(last[0].records.every((span) => span.traceId === C.FIRST_TRACE_ID)).toBe(true);
      // One end only: the sender adds none of its own.
      expect(closedLinks).toEqual([]);
      expect(sessionStarts()).toBe(0);
    });

    it('gets its end alone when the page closes after the trace session that followed it was refused', async () => {
      open[C.FIRST_TRACE_ID] = 1;
      const sender = createSender({ maxRecordsPerTrace: 3 });
      sender.enqueue([record('a')]);
      await settle();
      sender.enqueue([record('b')]);
      await settle();
      // `c` fills the first trace and starts the second; the first stays open for its late records.
      sender.enqueue([record('c')]);
      await settle();
      expect(sentIn(C.SECOND_TRACE_ID).map((span) => span.id)).toEqual([C.ROOT_SPAN_ID, 'c']);
      // The second trace's session ends early.
      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(401)));
      sender.enqueue([record('d')]);
      await settle();
      expect(onTraceRefused).toHaveBeenCalledWith(C.SECOND_TRACE_ID);
      fetchMock.mockClear();

      sender.close([record('closing')]);

      const last = spanRequests();
      expect(last).toHaveLength(1);
      expect(last[0].sessionToken).toBe(C.FIRST_SESSION_TOKEN);
      expect(last[0].records.map((span) => span.name)).toEqual([C.CLOSED_ROOT_NAME]);
      expect(closedLinks).toEqual([{ sequence: 1 }]);
      expect(sent().map((span) => span.id)).not.toContain('closing');
    });

    it('closes the older trace first when a second trace fills up within the drain time', async () => {
      open[C.FIRST_TRACE_ID] = 1;
      const sender = createSender();
      await leaveFirstTrace(sender);

      sender.enqueue([record('c')]);
      await settle();

      expect(sentIn(C.FIRST_TRACE_ID).at(-1)!.name).toBe(C.CLOSED_ROOT_NAME);
      expect(sentIn(C.THIRD_TRACE_ID).map((span) => span.id)).toEqual([C.ROOT_SPAN_ID, 'c']);
      expect(sessionStarts()).toBe(3);
    });
  });

  describe('a trace session the server no longer accepts', () => {
    it('files what started in its trace in the new trace, saying where it started', async () => {
      const sender = createSender({ maxRecordsPerTrace: 100 });
      sender.enqueue([record('a', C.FIRST_TRACE_ID)]);
      await settle();

      fetchMock.mockImplementationOnce(() => Promise.resolve(refused(401)));
      sender.enqueue([record('b', C.FIRST_TRACE_ID)]);
      await settle();
      await vi.advanceTimersByTimeAsync(TRACE_RETRY.MIN_DELAY_MS);

      expect(onTraceRefused).toHaveBeenCalledWith(C.FIRST_TRACE_ID);
      expect(onTraceId.mock.calls.map(([traceId]) => traceId)).toEqual([C.FIRST_TRACE_ID, undefined, C.SECOND_TRACE_ID]);
      const moved = sentIn(C.SECOND_TRACE_ID).find((span) => span.id === 'b')!;
      expect(moved.attributes[TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID]).toBe(C.FIRST_TRACE_ID);
      expect(sentIn(C.FIRST_TRACE_ID).find((span) => span.id === 'a')!.attributes).not.toHaveProperty(
        TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID
      );
      expect(sender.dropped).toBe(0);
    });
  });
});
