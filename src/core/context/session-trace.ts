import { randomHex, type TraceContext, type TraceContextProvider } from './trace';

/**
 * The trace of one app session: one open page of the app. The id lives in memory only, so a
 * reload, a sign-in redirect or a second tab is a new session.
 */
export interface SessionTrace {
  /** Trace id shared by every call and job start of the session. */
  readonly traceId: string;
  /** Sets the span calls sit under from now on, or clears it with `undefined`. */
  setActiveSpan(spanId: string | undefined): void;
  /** Provider to store under `TRACE_CONTEXT_KEY`. */
  readonly provider: TraceContextProvider;
}

/**
 * Creates a new session. While no span is active the provider reports the trace id alone, so a
 * job start sends no parent span. The W3C `traceparent` header still needs a parent id, so
 * `createTraceparent` fills a random one; until a span is active that header names no record.
 */
export function createSessionTrace(): SessionTrace {
  const traceId = randomHex(32);
  let activeSpanId: string | undefined;

  return {
    traceId,
    setActiveSpan(spanId: string | undefined): void {
      activeSpanId = spanId;
    },
    provider: (): TraceContext => (activeSpanId ? { traceId, spanId: activeSpanId } : { traceId }),
  };
}
