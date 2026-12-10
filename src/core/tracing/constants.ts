/** Execution-context key under which the page's {@link SessionTracer} is stored while session tracing is on. */
export const SESSION_TRACER_KEY = 'sessionTracer';

/** Trace routes of the Apps server, relative to the Apps API base of the organization. */
export const TRACE_ENDPOINTS = {
  SESSIONS: 'coded-apps/traces/sessions',
  SPANS: 'coded-apps/traces/spans',
} as const;

/** How the reference hierarchy names a coded app: the `ref.type` of the baggage entry. The one place this value is set. */
export const TRACE_REFERENCE_TYPE = 'apps';

/** Span types the tracer writes. */
export enum SpanType {
  APP_SESSION = 'AppSession',
  APP_LIFECYCLE = 'AppLifecycle',
  CODED_EVENT = 'CodedEvent',
  HTTP_CALL = 'HttpCall',
  JOB_START = 'JobStart',
}

/** Attribute that carries the span type from where a span is made to the exporter; not sent as an attribute. */
export const SPAN_TYPE_ATTRIBUTE = 'uipath.span_type';

/** Attribute that carries the server trace a span started in to the exporter; not sent as an attribute. */
export const SPAN_TRACE_ATTRIBUTE = 'uipath.trace_id';

/**
 * Attribute keys the tracer writes. The server owns the `app.`, `apps.`, `user.` and `visitor.`
 * prefixes. Keys are flat on the OpenTelemetry span; the `error.` pair is nested into one `error`
 * object in the record, which is the shape the platform's spans use.
 */
export const TRACE_ATTRIBUTES = {
  SESSION_STATUS: 'session.status',
  SESSION_END_REASON: 'session.end_reason',
  SESSION_ENTRY_PATH: 'session.entry_path',
  /** Which trace of the page's session this is, from 1. A session moves to a new trace when one fills up or its trace session ends. */
  SESSION_TRACE_SEQUENCE: 'session.trace_sequence',
  /** Trace id of the session's trace before this one. */
  SESSION_PREVIOUS_TRACE_ID: 'session.previous_trace_id',
  /**
   * On a record filed in another trace than the one it started in, because that trace could no
   * longer be written to: the trace its request named, where anything the server recorded for it sits.
   */
  SESSION_STARTED_IN_TRACE_ID: 'session.started_in_trace_id',
  SDK_VERSION: 'sdk.version',
  LIFECYCLE_EVENT: 'lifecycle.event',
  PAGE_PATH: 'page.path',
  /** On a page change: the page the user came from. */
  PAGE_PREVIOUS_PATH: 'page.previous_path',
  EVENT_NAME: 'event.name',
  EVENT_TARGET: 'event.target',
  HTTP_METHOD: 'http.method',
  HTTP_ROUTE: 'http.route',
  HTTP_STATUS_CODE: 'http.status_code',
  /** Sent nested, as the platform's spans carry it: `error: { type, message }`. */
  ERROR_TYPE: 'error.type',
  ERROR_MESSAGE: 'error.message',
  JOB_KEY: 'job.key',
  JOB_PROCESS_NAME: 'job.process_name',
  JOB_FOLDER_KEY: 'job.folder_key',
  RECORDS_DROPPED: 'sdk.records_dropped',
} as const;

/** The root record's `session.status`. */
export enum SessionStatus {
  RUNNING = 'Running',
  CLOSED = 'Closed',
}

/** The `lifecycle.event` of an app lifecycle record. */
export enum LifecycleEvent {
  OPENED = 'opened',
  HIDDEN = 'hidden',
  RESUMED = 'resumed',
  CLOSED = 'closed',
  /** The app moved to another of its pages without a page load. */
  NAVIGATED = 'navigated',
}

/** The root record's `session.end_reason`. */
export enum SessionEndReason {
  PAGE_CLOSED = 'page closed',
  TRACE_FULL = 'continued in a new trace',
}

/** Send and buffer limits. The server refuses a batch over 100 records or 256 KB. */
export const TRACE_LIMITS = {
  /** A batch goes out this often while records wait. */
  SEND_INTERVAL_MS: 15_000,
  MAX_RECORDS_PER_BATCH: 100,
  /**
   * Records written to one trace, the root included. A page left open keeps recording, and a trace
   * that only grows gets too large to store and to show, so past this the session carries on in a
   * new trace that names this one. What had started in the full trace by then is still filed in
   * it, so a trace ends a little over this.
   */
  MAX_RECORDS_PER_TRACE: 5_000,
  /** Kept under the server's 256 KB so the envelope never tips a batch over. */
  MAX_BATCH_BYTES: 240 * 1024,
  /** Browsers refuse a keepalive request once keepalive bodies in flight pass 64 KB. */
  KEEPALIVE_MAX_BYTES: 60 * 1024,
  /** Records kept while the server cannot be reached; the oldest are dropped first. */
  MAX_PENDING_BYTES: 1024 * 1024,
  MAX_ATTRIBUTES_BYTES: 32 * 1024,
  MAX_NAME_LENGTH: 256,
  /** A click stays active while its SDK calls run, at most this long. */
  CLICK_MAX_ACTIVE_MS: 30_000,
  /**
   * How long a trace the session has left still takes the records that started in it: the longest
   * a click runs, plus the time its last records wait for a batch.
   */
  TRACE_DRAIN_MAX_MS: 60_000,
  /** Query parameter names an app may list to keep on recorded page paths. */
  MAX_KEPT_QUERY_PARAM_NAMES: 20,
  /** Query parameters kept on one recorded page path. */
  MAX_KEPT_QUERY_PARAMS: 10,
  /** A kept query value longer than this is kept as `{id}`. */
  MAX_QUERY_VALUE_LENGTH: 64,
  /** Length of the control name a click or change record carries. */
  MAX_EVENT_TARGET_LENGTH: 120,
} as const;

/** Retry of a failed send: a random wait that doubles per failure. */
export const TRACE_RETRY = {
  STATUS_CODES: [408, 429, 500, 502, 503, 504] as readonly number[],
  MIN_DELAY_MS: 10_000,
  MAX_DELAY_MS: 60 * 60 * 1000,
  MAX_ATTEMPTS: 10,
} as const;
