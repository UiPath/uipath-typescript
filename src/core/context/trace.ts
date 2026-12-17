import { isRecord } from '@/utils/object';
import { TRACEPARENT, UIPATH_TRACEBAGGAGE, UIPATH_TRACEPARENT_ID } from '@/utils/constants/headers';
import { GUID_REGEX } from '@/utils/validation/guid';
import { warnTracing } from '../tracing/warn';
import type { ExecutionContext } from './execution';

/**
 * Context key under which a {@link TraceContextProvider} is stored. Nothing sets it until the app
 * opts into session tracing, so calls keep their own one-off trace ids by default.
 */
export const TRACE_CONTEXT_KEY = 'traceContext';

/** The trace an SDK call joins: the session's trace and, when there is one, the span the call sits under. */
export interface TraceContext {
  /** Trace id of the session: 32 lowercase hex characters, not all zero. */
  traceId: string;
  /** Span calls made now sit under: 16 lowercase hex characters, not all zero. */
  spanId?: string;
  /**
   * Names the app the session belongs to, as one `x-uipath-tracebaggage` entry. Set once the server
   * has said which app this is; a service that records the call files its spans under that app.
   */
  baggage?: string;
}

/**
 * Answers the trace context at the moment a call is made, or undefined while nothing is traced.
 * Called once per request, so the active span may change between calls.
 */
export type TraceContextProvider = () => TraceContext | undefined;

const TRACE_ID_REGEX = /^(?!0{32}$)[0-9a-f]{32}$/;
const SPAN_ID_REGEX = /^(?!0{16}$)[0-9a-f]{16}$/;
/** One baggage entry: `key=value` pairs joined by `;`. Nothing that could end the header or start another entry. */
const BAGGAGE_REGEX = /^[\w.]+=[\w.+-]+(;[\w.]+=[\w.+-]+){0,7}$/;
const REFERENCE_VERSION_REGEX = /^[\w.+-]{1,64}$/;

/**
 * Reads the current trace context from the provider in the execution context. Returns undefined
 * when no provider is set, the provider throws, or its trace id is not a valid W3C trace id, so a
 * faulty provider never fails a request. An invalid span id is dropped and the trace id kept.
 */
export function currentTraceContext(context: Pick<ExecutionContext, 'get'>): TraceContext | undefined {
  const provider = context.get<unknown>(TRACE_CONTEXT_KEY);
  if (typeof provider !== 'function') return undefined;

  let trace: unknown;
  try {
    trace = provider();
  } catch (error) {
    console.warn('[UiPath SDK] The trace context could not be read:', error);
    return undefined;
  }

  if (!isRecord(trace) || typeof trace.traceId !== 'string' || !TRACE_ID_REGEX.test(trace.traceId)) {
    return undefined;
  }
  const spanId = typeof trace.spanId === 'string' && SPAN_ID_REGEX.test(trace.spanId) ? trace.spanId : undefined;
  const baggage = typeof trace.baggage === 'string' && BAGGAGE_REGEX.test(trace.baggage) ? trace.baggage : undefined;
  return { traceId: trace.traceId, ...(spanId ? { spanId } : {}), ...(baggage ? { baggage } : {}) };
}

/**
 * Builds the `x-uipath-tracebaggage` entry that names what a trace belongs to: `ref.id`, `ref.type`
 * and, when known, `ref.v`, with keys in alphabetical order as the platform writes them. Returns
 * undefined unless the id is a UUID, which is the only id the platform's reference hierarchy takes.
 */
export function referenceBaggage(serviceType: string, referenceId: string, version?: string): string | undefined {
  if (!GUID_REGEX.test(referenceId)) return undefined;
  const pairs = [`ref.id=${referenceId.toLowerCase()}`, `ref.type=${serviceType}`];
  if (version !== undefined && REFERENCE_VERSION_REGEX.test(version)) pairs.push(`ref.v=${version}`);
  const baggage = pairs.join(';');
  return BAGGAGE_REGEX.test(baggage) ? baggage : undefined;
}

/**
 * The trace headers of one request.
 *
 * - A call inside a traced session carries the platform's own pair, `x-uipath-traceparent-id` and,
 *   once the app is known, `x-uipath-tracebaggage`. It does not carry the W3C `traceparent`: with
 *   one trace id for a whole session, that header would make a service's own request telemetry
 *   treat every call of the session as one operation.
 * - An untraced call carries a one-off id on both `traceparent` and `x-uipath-traceparent-id`.
 * - A request to an origin other than the configured API's carries none of them.
 */
export function traceHeaders(trace: TraceContext | undefined, url: string, apiBaseUrl: string): Record<string, string> {
  if (!sameOrigin(url, apiBaseUrl)) return {};
  const traceparent = createTraceparent(trace);
  if (!trace) return { [TRACEPARENT]: traceparent, [UIPATH_TRACEPARENT_ID]: traceparent };
  return {
    [UIPATH_TRACEPARENT_ID]: traceparent,
    ...(trace.baggage ? { [UIPATH_TRACEBAGGAGE]: trace.baggage } : {}),
  };
}

/** Whether an unreadable address was reported: every request checks one, so the console gets it once per page. */
let originCheckReported = false;

export function sameOrigin(url: string, baseUrl: string): boolean {
  try {
    return new URL(url).origin === new URL(baseUrl).origin;
  } catch (error) {
    if (!originCheckReported) {
      originCheckReported = true;
      // Only the error's class: its message can quote the address.
      warnTracing('could not read a request address, so the call goes without trace headers', error instanceof Error ? error.name : typeof error);
    }
    return false;
  }
}

/**
 * Builds a W3C `traceparent` value. Without a trace context, or for the part it lacks, a random
 * id is used, so an untraced call still carries a well-formed value.
 */
export function createTraceparent(trace?: TraceContext): string {
  const traceId = trace?.traceId ?? randomHex(32);
  const spanId = trace?.spanId ?? randomHex(16);
  return `00-${traceId}-${spanId}-01`;
}

/** Random lowercase hex of the given length, at most 32 characters. */
export function randomHex(length: number): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, length);
}
