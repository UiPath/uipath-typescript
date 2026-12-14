import type { ExecutionContext } from '../context/execution';
import type { TraceContext } from '../context/trace';
import { SESSION_TRACER_KEY } from './constants';

/** One span record as the Apps server's span route accepts it. */
export interface SpanRecord {
  id: string;
  traceId: string;
  parentId?: string;
  name: string;
  /** ISO 8601. */
  startTime: string;
  /** ISO 8601. Absent only while the span is running. */
  endTime?: string;
  spanType: string;
  /** `Running` is a span that has not ended: the session's root while the page is open. */
  status: 'Ok' | 'Error' | 'Running';
  attributes: Record<string, unknown>;
}

/** How a traced request ended. */
export interface TracedCallOutcome {
  statusCode?: number;
  error?: unknown;
}

/** A request being traced. */
export interface TracedCall {
  /** Trace context the request carries, so what the server records sits under this call. */
  readonly trace: TraceContext;
  /** Ends the record. Calling it again does nothing. */
  end(outcome?: TracedCallOutcome): void;
}

/** What is known about a job before it starts. */
export interface JobStartInfo {
  processName?: string;
  folderKey?: string;
}

/** A job start being traced. */
export interface TracedJobStart {
  /** Ends the record with the started job's key, or with the error that stopped the start. */
  end(outcome?: { jobKey?: string; error?: unknown }): void;
}

/**
 * The page's tracer, as request code sees it. Every method is safe to call at any time and never
 * throws, so tracing cannot fail a request.
 */
export interface SessionTracer {
  /** Starts the record of one HTTP request, or returns undefined when it cannot be recorded. */
  startHttpCall(method: string, path: string): TracedCall | undefined;
  /**
   * Starts the record of a job start. Call it before the request, while the click that asked for
   * the job is still running, so the record sits under that click.
   */
  startJobStart(info: JobStartInfo): TracedJobStart | undefined;
}

/** Reads the tracer from the execution context; undefined unless the app turned session tracing on. */
export function sessionTracerOf(context: Pick<ExecutionContext, 'get'>): SessionTracer | undefined {
  const tracer = context.get<Partial<SessionTracer>>(SESSION_TRACER_KEY);
  return typeof tracer?.startHttpCall === 'function' && typeof tracer.startJobStart === 'function'
    ? (tracer as SessionTracer)
    : undefined;
}
