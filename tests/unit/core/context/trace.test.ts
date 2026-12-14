import { describe, it, expect, vi, afterEach } from 'vitest';
import { ExecutionContext } from '@/core/context/execution';
import {
  TRACE_CONTEXT_KEY,
  TraceContextProvider,
  createTraceparent,
  currentTraceContext,
  referenceBaggage,
  traceHeaders,
} from '@/core/context/trace';
import { TRACE_CONTEXT_TEST_CONSTANTS, TRACEPARENT_REGEX } from '@tests/utils/constants/tracing';

const C = TRACE_CONTEXT_TEST_CONSTANTS;

function contextWith(provider: unknown): ExecutionContext {
  const context = new ExecutionContext();
  context.set(TRACE_CONTEXT_KEY, provider);
  return context;
}

describe('currentTraceContext', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns undefined when no provider is set', () => {
    expect(currentTraceContext(new ExecutionContext())).toBeUndefined();
  });

  it('returns undefined when the stored value is not a function', () => {
    expect(currentTraceContext(contextWith({ traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID }))).toBeUndefined();
  });

  it('returns undefined while the provider reports no trace', () => {
    expect(currentTraceContext(contextWith(() => undefined))).toBeUndefined();
  });

  it('returns the trace and span ids the provider reports', () => {
    const provider: TraceContextProvider = () => ({
      traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
      spanId: TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID,
    });

    expect(currentTraceContext(contextWith(provider))).toEqual({
      traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
      spanId: TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID,
    });
  });

  it('asks the provider on every read, so a new active span is picked up', () => {
    let spanId: string = TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID;
    const context = contextWith(() => ({ traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID, spanId }));

    const first = currentTraceContext(context);
    spanId = TRACE_CONTEXT_TEST_CONSTANTS.OTHER_SPAN_ID;
    const second = currentTraceContext(context);

    expect(first?.spanId).toBe(TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID);
    expect(second?.spanId).toBe(TRACE_CONTEXT_TEST_CONSTANTS.OTHER_SPAN_ID);
  });

  it('returns the trace id alone when the provider reports no span', () => {
    const provider: TraceContextProvider = () => ({ traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID });

    expect(currentTraceContext(contextWith(provider))).toEqual({ traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID });
  });

  it.each([
    ['all zero', TRACE_CONTEXT_TEST_CONSTANTS.ZERO_TRACE_ID],
    ['uppercase', TRACE_CONTEXT_TEST_CONSTANTS.UPPERCASE_TRACE_ID],
    ['too short', TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID],
  ])('returns undefined for a trace id that is %s', (_label, traceId) => {
    expect(currentTraceContext(contextWith(() => ({ traceId })))).toBeUndefined();
  });

  it.each([
    ['all zero', TRACE_CONTEXT_TEST_CONSTANTS.ZERO_SPAN_ID],
    ['too short', TRACE_CONTEXT_TEST_CONSTANTS.SHORT_SPAN_ID],
    ['uppercase', TRACE_CONTEXT_TEST_CONSTANTS.UPPERCASE_SPAN_ID],
  ])('keeps the trace id and drops a span id that is %s', (_label, spanId) => {
    const context = contextWith(() => ({ traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID, spanId }));

    expect(currentTraceContext(context)).toEqual({ traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID });
  });

  it('returns undefined and warns when the provider throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const context = contextWith(() => {
      throw new Error(TRACE_CONTEXT_TEST_CONSTANTS.PROVIDER_ERROR_MESSAGE);
    });

    expect(currentTraceContext(context)).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('trace context'), expect.any(Error));
  });
});

describe('createTraceparent', () => {
  it('builds a random W3C traceparent without a trace context', () => {
    const value = createTraceparent();

    expect(value).toMatch(TRACEPARENT_REGEX);
    expect(createTraceparent()).not.toBe(value);
  });

  it('uses the trace and span ids of the trace context', () => {
    const value = createTraceparent({
      traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
      spanId: TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID,
    });

    expect(value).toBe(`00-${TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID}-${TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID}-01`);
  });

  it('keeps the trace id and fills a random span id when the context has no span', () => {
    const value = createTraceparent({ traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID });

    expect(value).toMatch(TRACEPARENT_REGEX);
    expect(value.split('-')[1]).toBe(TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID);
  });
});

describe('currentTraceContext baggage', () => {
  it('keeps a well-formed baggage entry', () => {
    const context = contextWith(() => ({ traceId: C.TRACE_ID, baggage: C.BAGGAGE }));

    expect(currentTraceContext(context)).toEqual({ traceId: C.TRACE_ID, baggage: C.BAGGAGE });
  });

  it.each(['ref.id=a,ref.id=b', 'ref.id=a\r\nX-Injected: 1', 'no pairs', ''])('drops a baggage value that is not one entry: %j', (baggage) => {
    const context = contextWith(() => ({ traceId: C.TRACE_ID, baggage }));

    expect(currentTraceContext(context)).toEqual({ traceId: C.TRACE_ID });
  });
});

describe('referenceBaggage', () => {
  it('names the reference with its keys in alphabetical order', () => {
    expect(referenceBaggage('apps', C.APP_ID, C.APP_VERSION)).toBe(C.BAGGAGE);
  });

  it('writes the id in lowercase and leaves out a missing version', () => {
    expect(referenceBaggage('apps', C.APP_ID.toUpperCase())).toBe(`ref.id=${C.APP_ID};ref.type=apps`);
  });

  it('leaves out a version that could break the header', () => {
    expect(referenceBaggage('apps', C.APP_ID, '1.0;ref.id=x')).toBe(`ref.id=${C.APP_ID};ref.type=apps`);
  });

  it('returns nothing for an id that is not a UUID', () => {
    expect(referenceBaggage('apps', 'my-app')).toBeUndefined();
  });
});

describe('traceHeaders', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends a one-off id on both trace headers for an untraced call', () => {
    const headers = traceHeaders(undefined, C.API_URL, C.API_BASE_URL);

    expect(headers.traceparent).toMatch(TRACEPARENT_REGEX);
    expect(headers).toEqual({ traceparent: headers.traceparent, 'x-uipath-traceparent-id': headers.traceparent });
  });

  it('sends only the platform trace header for a traced call', () => {
    const headers = traceHeaders({ traceId: C.TRACE_ID, spanId: C.SPAN_ID }, C.API_URL, C.API_BASE_URL);

    expect(headers).toEqual({ 'x-uipath-traceparent-id': `00-${C.TRACE_ID}-${C.SPAN_ID}-01` });
  });

  it('adds the baggage header when the trace context names the app', () => {
    const headers = traceHeaders({ traceId: C.TRACE_ID, spanId: C.SPAN_ID, baggage: C.BAGGAGE }, C.API_URL, C.API_BASE_URL);

    expect(headers['x-uipath-tracebaggage']).toBe(C.BAGGAGE);
  });

  it.each([C.OTHER_ORIGIN_URL, 'not a url'])('sends no trace header to %s', (url) => {
    expect(traceHeaders({ traceId: C.TRACE_ID, baggage: C.BAGGAGE }, url, C.API_BASE_URL)).toEqual({});
    expect(traceHeaders(undefined, url, C.API_BASE_URL)).toEqual({});
  });

  it('says once, by error class only, that a request address could not be read', async () => {
    vi.resetModules();
    const fresh = await import('@/core/context/trace');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    fresh.traceHeaders(undefined, 'not a url', C.API_BASE_URL);
    fresh.traceHeaders(undefined, 'still not a url', C.API_BASE_URL);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('could not read a request address'), 'TypeError');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('not a url');
  });
});
