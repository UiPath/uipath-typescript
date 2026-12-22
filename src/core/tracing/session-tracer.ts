import {
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  TraceFlags,
  trace,
  type Context,
  type HrTime,
  type Span,
  type Tracer,
} from '@opentelemetry/api';
import type { ReadableSpan, SpanExporter, TracerProvider } from '@opentelemetry/sdk-trace';
import type { SessionTrace } from '../context/session-trace';
import { randomHex, referenceBaggage, type TraceContext, type TraceContextProvider } from '../context/trace';
import { ClickWindow, describeTarget, watchClicks } from './click-window';
import {
  LifecycleEvent,
  SessionEndReason,
  SessionStatus,
  SpanType,
  SPAN_TRACE_ATTRIBUTE,
  SPAN_TYPE_ATTRIBUTE,
  TRACE_ATTRIBUTES,
  TRACE_LIMITS,
  TRACE_REFERENCE_TYPE,
} from './constants';
import { pageKey, templatePage, templateRoute } from './route-template';
import { watchRoutes } from './route-watch';
import { TraceSender, type PendingRecord, type TraceLink, type TracedApp } from './trace-sender';
import type { JobStartInfo, SessionTracer, TracedCall, TracedCallOutcome, TracedJobStart } from './types';
import { isBrowser } from '../../utils/platform';
import { warnTracing } from './warn';

const TRACER_NAME = 'uipath-ts-sdk-session';
const ROOT_SPAN_NAME = 'App session';

/**
 * The span SDK the tracer builds its records with. Handed in rather than imported, so the module is
 * loaded only on a page that records its session; the CLI and coded functions never load it.
 */
export type SpanSdk = Pick<typeof import('@opentelemetry/sdk-trace'), 'BatchSpanProcessor' | 'TracerProvider'>;

export interface SessionTracerOptions {
  /** The page's session trace; the tracer reports the span calls sit under through it. */
  session: SessionTrace;
  sdk: SpanSdk;
  /** Apps API base of the organization, without a trailing slash. */
  appsBaseUrl: string;
  /** The signed-in user's token. Rejects while nobody is signed in. */
  getToken: () => Promise<string>;
  folderKey?: string;
  /** The deployed app's system name, from its page; picks the app when several share one OAuth client. */
  appSystemName?: string;
  /** Query parameter names whose values are kept on recorded page paths; every other parameter is dropped. */
  keptQueryParams?: readonly string[];
  /** Records one trace takes before the session moves to a new one; the tracer's own limit when left out. */
  maxRecordsPerTrace?: number;
  sdkVersion: string;
}

/**
 * Records one app session in a browser: the session itself, the page's lifecycle and page changes,
 * clicks, form submits and choices, the HTTP requests the SDK makes and the jobs the app starts. OpenTelemetry builds the
 * records and batches them by time and count; {@link TraceSender} sends them.
 *
 * The session's root record is written by hand, not as an OpenTelemetry span: a span is exported
 * only once it ends, and the root has to exist while the session is still open.
 */
export class BrowserSessionTracer implements SessionTracer {
  private readonly session: SessionTrace;
  private readonly sdkVersion: string;
  private readonly rootSpanId = randomHex(16);
  private readonly startedAt = new Date();
  private readonly keptQueryParams: readonly string[];
  private readonly entryPath: string;
  private readonly sender: TraceSender;
  private readonly provider: TracerProvider;
  private readonly tracer: Tracer;
  private readonly stopWatching: Array<() => void> = [];
  private readonly clicks: ClickWindow<Span>;
  /** Clicks that changed the page. Such a click is recorded even when it made no SDK call. */
  private readonly navigatingClicks = new WeakSet<Span>();
  /** The page the app is on, as it is compared; never recorded. */
  private currentPageKey = '';
  /** The page the app is on, as it is recorded. */
  private currentPath: string;
  private stopWatchingRoutes?: () => void;
  /** Trace id the server issued; records are filed under it, so calls name it once it exists. */
  private serverTraceId?: string;
  /**
   * The server trace each running click started in. A click and everything it leads to stay in
   * that trace, also when the session has moved to a new one meanwhile.
   */
  private readonly clickTraces = new WeakMap<Span, string>();
  /** Server traces that can no longer be written to. What started in one is filed in the current trace. */
  private readonly refusedTraces = new Set<string>();
  /** Per server trace, the records that started in it and have not been handed to the sender. */
  private readonly openRecords = new Map<string, number>();
  /** Names the app on calls made in the server's trace; set only when the server said which app this is. */
  private baggage?: string;
  private started = false;
  /** Set once the page is going away; nothing is recorded after that. */
  private closed = false;

  constructor(options: SessionTracerOptions) {
    this.session = options.session;
    this.sdkVersion = options.sdkVersion;
    this.keptQueryParams = keptNames(options.keptQueryParams);
    this.entryPath = this.pagePath();
    this.currentPath = this.entryPath;
    this.sender = new TraceSender({
      appsBaseUrl: options.appsBaseUrl,
      getToken: options.getToken,
      folderKey: options.folderKey,
      appSystemName: options.appSystemName,
      maxRecordsPerTrace: options.maxRecordsPerTrace,
      rootRecord: () => this.rootRecord(),
      closedRootRecord: (link) => this.rootRecord(new Date().toISOString(), SessionEndReason.TRACE_FULL, link),
      openIn: (traceId) => this.openRecords.get(traceId) ?? 0,
      onTraceRefused: (traceId) => this.onTraceRefused(traceId),
      onTraceId: (traceId, app) => this.onServerTraceId(traceId, app),
      isHidden: () => isBrowser && document.visibilityState === 'hidden',
      // Nothing more can be sent, so nothing more is recorded: the page stops paying for records that are thrown away.
      onStop: () => this.stopRecording(),
    });

    // The batch goes out on the interval, or at once when it is full. A record is under 1 KB, so a
    // full batch is far below the size the server accepts and needs no size trigger of its own.
    const batch = new options.sdk.BatchSpanProcessor({
      exporter: new SenderExporter(this.sender, (traceId) => this.recordHandedOver(traceId)),
      // Spread over the interval, so pages opened together do not send together.
      scheduledDelayMillis: Math.round(TRACE_LIMITS.SEND_INTERVAL_MS * (0.8 + Math.random() * 0.2)),
      maxExportBatchSize: TRACE_LIMITS.MAX_RECORDS_PER_BATCH - 1,
    });
    this.provider = new options.sdk.TracerProvider({ spanProcessors: [batch] });
    this.tracer = this.provider.getTracer(TRACER_NAME, this.sdkVersion);
    this.clicks = new ClickWindow<Span>(
      {
        onOpen: (event) => this.clickSpan(event),
        // A click that led to no SDK call and no page change says nothing about what the app did.
        // A span is sent only once it ends, so one left open is never sent.
        onClose: (span, calls) => {
          if (calls > 0 || this.navigatingClicks.has(span)) span.end();
          else this.recordHandedOver(this.clickTraces.get(span));
        },
        onActiveChange: () => this.reportActiveSpan(),
      },
      { maxActiveMs: TRACE_LIMITS.CLICK_MAX_ACTIVE_MS },
    );
  }

  /**
   * The trace context of a call made now. Once the server has issued the trace, it names that trace
   * and the running click, or the session root between clicks, so a call or a job always sits under
   * a record that exists. Under a click it names the trace the click started in, which is where the
   * click's record is filed. Before a trace exists, and when the app cannot be traced, it is the
   * session's own id with no span.
   */
  readonly traceContext: TraceContextProvider = (): TraceContext | undefined => {
    const traceId = this.traceNow();
    if (!traceId) return this.session.provider();
    return this.inServerTrace(traceId, this.activeSpanId());
  };

  /** Starts listening to the page. Calling it again does nothing. */
  start(): void {
    if (this.started || !isBrowser) return;
    this.started = true;
    this.guard(() => {
      this.stopWatching.push(
        watchClicks(document, this.clicks),
        listen(document, 'visibilitychange', () => this.onVisibilityChange()),
        listen(window, 'pagehide', () => this.close()),
      );
      this.lifecycle(LifecycleEvent.OPENED);
    });
    // On its own, so a page whose history cannot be watched still records everything else.
    this.guard(() => {
      this.currentPageKey = pageKey(location);
      this.stopWatchingRoutes = watchRoutes(window, () => this.onNavigate());
    });
  }

  /** A user token became available: start the trace session now, so the wait before calls are linked is short. */
  onTokenAvailable(): void {
    void this.sender.flush();
  }

  startHttpCall(method: string, path: string): TracedCall | undefined {
    if (this.closed) return undefined;
    try {
      // Read before the call is registered: the trace the request names is the one its record is filed in.
      const traceId = this.traceNow();
      const settle = this.clicks.beginCall();
      const span = this.tracer.startSpan(
        `${method} ${templateRoute(path)}`.slice(0, TRACE_LIMITS.MAX_NAME_LENGTH),
        {
          kind: SpanKind.CLIENT,
          attributes: {
            ...this.startedIn(traceId),
            [SPAN_TYPE_ATTRIBUTE]: SpanType.HTTP_CALL,
            [TRACE_ATTRIBUTES.HTTP_METHOD]: method,
            [TRACE_ATTRIBUTES.HTTP_ROUTE]: templateRoute(path),
          },
        },
        this.parentContext(),
      );
      let ended = false;
      return {
        // Before the server issues the trace, this record's span id would name a parent in a trace
        // the record is never filed under, so the request carries the session's id alone.
        trace: traceId ? this.inServerTrace(traceId, span.spanContext().spanId) : { traceId: this.session.traceId },
        end: (outcome: TracedCallOutcome = {}): void => {
          if (ended) return;
          ended = true;
          this.guard(() => {
            if (outcome.statusCode !== undefined) span.setAttribute(TRACE_ATTRIBUTES.HTTP_STATUS_CODE, outcome.statusCode);
            if (outcome.error !== undefined) markFailed(span, outcome.error, outcome.statusCode);
            span.end();
          });
          // After the record, so the code that waited on this call finds its click open again.
          this.guard(() => settle?.());
        },
      };
    } catch (error) {
      warnTracing('could not start the call record', error);
      return undefined;
    }
  }

  startJobStart(info: JobStartInfo): TracedJobStart | undefined {
    if (this.closed) return undefined;
    try {
      const settle = this.clicks.beginCall();
      const span = this.tracer.startSpan(
        `Start job${info.processName ? ` ${info.processName}` : ''}`.slice(0, TRACE_LIMITS.MAX_NAME_LENGTH),
        {
          attributes: {
            ...this.startedIn(this.traceNow()),
            [SPAN_TYPE_ATTRIBUTE]: SpanType.JOB_START,
            ...(info.processName ? { [TRACE_ATTRIBUTES.JOB_PROCESS_NAME]: info.processName } : {}),
            ...(info.folderKey ? { [TRACE_ATTRIBUTES.JOB_FOLDER_KEY]: info.folderKey } : {}),
          },
        },
        this.parentContext(),
      );
      let ended = false;
      return {
        end: (outcome = {}): void => {
          if (ended) return;
          ended = true;
          this.guard(() => {
            if (outcome.jobKey) span.setAttribute(TRACE_ATTRIBUTES.JOB_KEY, outcome.jobKey);
            if (outcome.error !== undefined) markFailed(span, outcome.error);
            span.end();
          });
          this.guard(() => settle?.());
        },
      };
    } catch (error) {
      warnTracing('could not start the job start record', error);
      return undefined;
    }
  }

  /** Stops listening to the page and gives the page's history methods back. Records nothing after. */
  private stopRecording(): void {
    this.closed = true;
    for (const stop of this.stopWatching.splice(0)) this.guard(stop);
    this.guard(() => this.stopWatchingRoutes?.());
    this.stopWatchingRoutes = undefined;
    this.guard(() => this.clicks.stop());
  }

  /** Stops listening and sending. For tests and for an instance that is thrown away. */
  async shutdown(): Promise<void> {
    for (const stop of this.stopWatching.splice(0)) stop();
    this.stopWatchingRoutes?.();
    this.clicks.stop();
    this.sender.shutdown();
    await this.provider.shutdown().catch((error: unknown) => warnTracing('could not shut down the tracer', error));
  }

  private onServerTraceId(traceId: string | undefined, app?: TracedApp): void {
    this.serverTraceId = traceId;
    this.baggage = traceId && app ? referenceBaggage(TRACE_REFERENCE_TYPE, app.appId, app.appVersion) : undefined;
    this.reportActiveSpan();
  }

  /** The server stopped taking writes to a trace: what started in it is filed in the current trace from now on. */
  private onTraceRefused(traceId: string): void {
    this.refusedTraces.add(traceId);
    this.openRecords.delete(traceId);
  }

  /**
   * The server trace a record made now is filed in, and a call made now names: the trace the
   * running click started in, so a click and what it leads to stay together, or the current trace
   * between clicks. Undefined while no server trace exists.
   */
  private traceNow(): string | undefined {
    const click = this.clicks.active();
    const started = click ? this.clickTraces.get(click) : undefined;
    return started && !this.refusedTraces.has(started) ? started : this.serverTraceId;
  }

  /** Marks a record as started in the given server trace, and counts it until it is handed to the sender. */
  private startedIn(traceId: string | undefined): Record<string, string> {
    if (!traceId) return {};
    this.openRecords.set(traceId, (this.openRecords.get(traceId) ?? 0) + 1);
    return { [SPAN_TRACE_ATTRIBUTE]: traceId };
  }

  /** A record reached the sender, or will never be sent. Once none is left for a trace the session left, that trace can be closed. */
  private recordHandedOver(traceId: string | undefined): void {
    if (!traceId) return;
    const open = this.openRecords.get(traceId);
    if (open === undefined) return;
    if (open > 1) {
      this.openRecords.set(traceId, open - 1);
      return;
    }
    this.openRecords.delete(traceId);
    if (traceId !== this.serverTraceId) void this.sender.flush();
  }

  /** The context of a call under the given span of a server trace. */
  private inServerTrace(traceId: string, spanId: string): TraceContext {
    return { traceId, spanId, ...(this.baggage ? { baggage: this.baggage } : {}) };
  }

  /** Keeps the session trace in step: it names a span only while records are filed under a server trace. */
  private reportActiveSpan(): void {
    this.session.setActiveSpan(this.traceNow() ? this.activeSpanId() : undefined);
  }

  /** The span a call made now sits under: the running click, or the session root between clicks. */
  private activeSpanId(): string {
    return this.clicks.active()?.spanContext().spanId ?? this.rootSpanId;
  }

  /** Parent of a record made now: the running click, or the session root. */
  private parentContext(parentSpanId: string = this.activeSpanId()): Context {
    return trace.setSpanContext(ROOT_CONTEXT, {
      traceId: this.session.traceId,
      spanId: parentSpanId,
      traceFlags: TraceFlags.SAMPLED,
    });
  }

  /** The record of a click or submit; it ends when the click window closes. */
  private clickSpan(event: Event): Span {
    const target = describeTarget(event);
    const traceId = this.serverTraceId;
    const span = this.tracer.startSpan(
      `${event.type} ${target}`.slice(0, TRACE_LIMITS.MAX_NAME_LENGTH),
      {
        attributes: {
          ...this.startedIn(traceId),
          [SPAN_TYPE_ATTRIBUTE]: SpanType.CODED_EVENT,
          [TRACE_ATTRIBUTES.EVENT_NAME]: event.type,
          [TRACE_ATTRIBUTES.EVENT_TARGET]: target,
          [TRACE_ATTRIBUTES.PAGE_PATH]: this.pagePath(),
        },
      },
      this.parentContext(this.rootSpanId),
    );
    if (traceId) this.clickTraces.set(span, traceId);
    return span;
  }

  private lifecycle(event: LifecycleEvent): void {
    if (this.closed) return;
    this.guard(() => {
      this.tracer
        .startSpan(
          `App ${event}`,
          {
            attributes: {
              ...this.startedIn(this.serverTraceId),
              [SPAN_TYPE_ATTRIBUTE]: SpanType.APP_LIFECYCLE,
              [TRACE_ATTRIBUTES.LIFECYCLE_EVENT]: event,
              [TRACE_ATTRIBUTES.PAGE_PATH]: this.pagePath(),
            },
          },
          this.parentContext(this.rootSpanId),
        )
        .end();
    });
  }

  /**
   * The page's address may have changed. When the app is on another page, one record says so. It
   * sits under the click that caused it, which is then recorded whether or not it made an SDK call,
   * or under the session when no click is running (the back button, a redirect, a timer).
   */
  private onNavigate(): void {
    if (this.closed) return;
    const key = pageKey(location);
    if (key === this.currentPageKey) return;
    const previousPath = this.currentPath;
    this.currentPageKey = key;
    const path = this.pagePath();
    this.currentPath = path;
    const click = this.clicks.active();
    if (click) this.navigatingClicks.add(click);
    this.tracer
      .startSpan(
        `App ${LifecycleEvent.NAVIGATED} ${path}`.slice(0, TRACE_LIMITS.MAX_NAME_LENGTH),
        {
          attributes: {
            ...this.startedIn(this.traceNow()),
            [SPAN_TYPE_ATTRIBUTE]: SpanType.APP_LIFECYCLE,
            [TRACE_ATTRIBUTES.LIFECYCLE_EVENT]: LifecycleEvent.NAVIGATED,
            [TRACE_ATTRIBUTES.PAGE_PATH]: path,
            [TRACE_ATTRIBUTES.PAGE_PREVIOUS_PATH]: previousPath,
          },
        },
        this.parentContext(),
      )
      .end();
  }

  private onVisibilityChange(): void {
    // The browser reports the page hidden right after it reports it going away; the session is over by then.
    if (this.closed) return;
    if (document.visibilityState !== 'hidden') {
      this.lifecycle(LifecycleEvent.RESUMED);
      return;
    }
    this.lifecycle(LifecycleEvent.HIDDEN);
    // A hidden page may never run again, so what waits in the batch goes to the sender now.
    void this.provider.forceFlush().catch((error: unknown) => warnTracing('could not flush records as the page was hidden', error));
  }

  /** The page is going away: write "App closed" and the root record with its end time, and record nothing more. */
  private close(): void {
    if (this.closed) return;
    this.closed = true;
    // The history methods go back to the page's own, in case the browser keeps the page.
    this.guard(() => this.stopWatchingRoutes?.());
    this.guard(() => {
      const now = new Date().toISOString();
      this.sender.close([
        this.rootRecord(now),
        {
          id: randomHex(16),
          parentId: this.rootSpanId,
          name: `App ${LifecycleEvent.CLOSED}`,
          startTime: now,
          endTime: now,
          spanType: SpanType.APP_LIFECYCLE,
          status: 'Ok',
          attributes: { [TRACE_ATTRIBUTES.LIFECYCLE_EVENT]: LifecycleEvent.CLOSED, [TRACE_ATTRIBUTES.PAGE_PATH]: this.pagePath() },
        },
      ]);
    });
  }

  /** The session's root record: running, with no end time, until `endedAt` is given. */
  private rootRecord(endedAt?: string, endReason: SessionEndReason = SessionEndReason.PAGE_CLOSED, link: TraceLink = this.sender.link): PendingRecord {
    const startTime = this.startedAt.toISOString();
    const { sequence, previousTraceId } = link;
    return {
      id: this.rootSpanId,
      name: ROOT_SPAN_NAME,
      startTime,
      ...(endedAt ? { endTime: endedAt } : {}),
      spanType: SpanType.APP_SESSION,
      status: endedAt ? 'Ok' : 'Running',
      attributes: {
        [TRACE_ATTRIBUTES.SESSION_STATUS]: endedAt ? SessionStatus.CLOSED : SessionStatus.RUNNING,
        [TRACE_ATTRIBUTES.SESSION_ENTRY_PATH]: this.entryPath,
        [TRACE_ATTRIBUTES.SDK_VERSION]: this.sdkVersion,
        ...(sequence > 0 ? { [TRACE_ATTRIBUTES.SESSION_TRACE_SEQUENCE]: sequence } : {}),
        ...(previousTraceId ? { [TRACE_ATTRIBUTES.SESSION_PREVIOUS_TRACE_ID]: previousTraceId } : {}),
        ...(endedAt ? { [TRACE_ATTRIBUTES.SESSION_END_REASON]: endReason } : {}),
        ...(this.sender.dropped > 0 ? { [TRACE_ATTRIBUTES.RECORDS_DROPPED]: this.sender.dropped } : {}),
      },
    };
  }

  /** The page's path with ids masked, like a request route, and the query parameters the app listed. */
  private pagePath(): string {
    return typeof location === 'undefined' ? '' : templatePage(location, this.keptQueryParams);
  }

  /** Runs tracing work so that a failure in it never reaches the app. */
  private guard(work: () => void): void {
    try {
      work();
    } catch (error) {
      warnTracing('a tracing step failed', error);
    }
  }
}

/** Hands the spans OpenTelemetry batched to the sender, which owns retries. */
class SenderExporter implements SpanExporter {
  private readonly sender: TraceSender;
  private readonly onHandedOver: (traceId: string | undefined) => void;

  constructor(sender: TraceSender, onHandedOver: (traceId: string | undefined) => void) {
    this.sender = sender;
    this.onHandedOver = onHandedOver;
  }

  export(spans: ReadableSpan[], resultCallback: (result: { code: number }) => void): void {
    try {
      this.sender.enqueue(spans.map(toRecord));
    } catch (error) {
      // The batch still counts as handed over, so OpenTelemetry does not retry it.
      warnTracing('records could not be prepared and were dropped', error);
    }
    for (const span of spans) this.onHandedOver(startedInTrace(span));
    resultCallback({ code: 0 });
  }

  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}

/** The server trace a span started in, when one existed. */
function startedInTrace(span: ReadableSpan): string | undefined {
  const traceId = span.attributes[SPAN_TRACE_ATTRIBUTE];
  return typeof traceId === 'string' ? traceId : undefined;
}

function toRecord(span: ReadableSpan): PendingRecord {
  const { [SPAN_TYPE_ATTRIBUTE]: spanType, [SPAN_TRACE_ATTRIBUTE]: _startedIn, ...flat } = span.attributes;
  const attributes = nestError(flat);
  const parentId = span.parentSpanContext?.spanId;
  const traceId = startedInTrace(span);
  return {
    id: span.spanContext().spanId,
    ...(traceId ? { traceId } : {}),
    ...(parentId ? { parentId } : {}),
    name: span.name,
    startTime: toIso(span.startTime),
    endTime: toIso(span.endTime),
    spanType: typeof spanType === 'string' ? spanType : SpanType.CODED_EVENT,
    status: span.status.code === SpanStatusCode.ERROR ? 'Error' : 'Ok',
    attributes: JSON.stringify(attributes).length <= TRACE_LIMITS.MAX_ATTRIBUTES_BYTES ? attributes : {},
  };
}

function toIso([seconds, nanos]: HrTime): string {
  return new Date(seconds * 1000 + nanos / 1e6).toISOString();
}

/**
 * Marks a span failed with the platform's error shape, `error: { type, message }`. The message is
 * the HTTP status or the error's class, never the error's own message, which can quote the server's
 * reply or what the user sent.
 */
function markFailed(span: Span, error: unknown, statusCode?: number): void {
  const type = errorType(error);
  span.setAttribute(TRACE_ATTRIBUTES.ERROR_TYPE, type);
  span.setAttribute(TRACE_ATTRIBUTES.ERROR_MESSAGE, statusCode !== undefined ? `HTTP ${statusCode}` : type);
  span.setStatus({ code: SpanStatusCode.ERROR });
}

/** The error's class. */
function errorType(error: unknown): string {
  const type = (error as { type?: unknown } | null)?.type;
  if (typeof type === 'string') return type;
  return error instanceof Error ? error.name : typeof error;
}

const ERROR_PREFIX = 'error.';

/** Nests the flat `error.*` span attributes into one `error` object, the shape the platform's spans use. */
function nestError(attributes: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  let error: Record<string, unknown> | undefined;
  for (const [key, value] of Object.entries(attributes)) {
    if (key.startsWith(ERROR_PREFIX)) {
      error ??= {};
      error[key.slice(ERROR_PREFIX.length)] = value;
    } else {
      result[key] = value;
    }
  }
  return error ? { ...result, error } : result;
}

/** The names an app listed, as given: strings only, and no more than the tracer keeps. */
function keptNames(names: readonly string[] | undefined): readonly string[] {
  if (!Array.isArray(names)) return [];
  return names.filter((name): name is string => typeof name === 'string' && name !== '').slice(0, TRACE_LIMITS.MAX_KEPT_QUERY_PARAM_NAMES);
}

function listen(target: EventTarget, type: string, listener: () => void): () => void {
  target.addEventListener(type, listener);
  return () => target.removeEventListener(type, listener);
}
