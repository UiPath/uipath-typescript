import { CONTENT_TYPES, FOLDER_KEY, UIPATH_TRACE_SESSION } from '../../utils/constants/headers';
import { parseRetryAfter } from '../../utils/http/retry-policy';
import { TRACE_ATTRIBUTES, TRACE_ENDPOINTS, TRACE_LIMITS, TRACE_RETRY } from './constants';
import type { SpanRecord } from './types';
import { warnTracing } from './warn';

/**
 * A record before it is filed under a server trace. `traceId` is the server trace that was current
 * when the record started, which is the trace its request named; the record is filed there while
 * that trace can still be written to. Without it the record goes to the current trace.
 */
export type PendingRecord = Omit<SpanRecord, 'traceId'> & { traceId?: string };

export interface TraceSenderOptions {
  /** Apps API base of the organization, without a trailing slash. */
  appsBaseUrl: string;
  /** The signed-in user's token. Rejects while nobody is signed in. */
  getToken: () => Promise<string>;
  /** Picks the deployment when the app is deployed to more than one folder. */
  folderKey?: string;
  /** Picks the app when several apps share one OAuth client. Sent in the body, so no extra header needs CORS. */
  appSystemName?: string;
  /** The session's root record, written first in every trace the server issues. */
  rootRecord: () => PendingRecord;
  /** The root record with its end, written last in a trace the session left. `link` is that trace's place in the session. */
  closedRootRecord?: (link: TraceLink) => PendingRecord;
  /** How many records that started in the given trace have not been handed over yet. */
  openIn?: (traceId: string) => number;
  /** Called when the server no longer takes writes to a trace, so nothing more can be filed in it. */
  onTraceRefused?: (traceId: string) => void;
  /** Records one trace takes before the session moves to a new one. */
  maxRecordsPerTrace?: number;
  /**
   * Called with the trace id the server issued, or undefined once that trace can no longer be written to.
   * `app` is the deployed app the server filed the trace under, when it said so.
   */
  onTraceId: (traceId: string | undefined, app?: TracedApp) => void;
  /** Whether the page is hidden, when a request may not outlive it unless sent with keepalive. */
  isHidden?: () => boolean;
  /** Called once when sending stops for good, so whatever builds records can stop too. */
  onStop?: () => void;
}

/** The deployed app a trace session belongs to, as the server named it. */
export interface TracedApp {
  appId: string;
  appVersion?: string;
}

interface TraceSession {
  traceId: string;
  token: string;
  app?: TracedApp;
}

/** Where the current trace sits among the traces of the page's session. */
export interface TraceLink {
  /** 1 for the session's first trace; 0 before any trace exists. */
  sequence: number;
  /** The trace the session was recorded in before this one. */
  previousTraceId?: string;
}

interface Sized {
  record: PendingRecord;
  bytes: number;
}

/** A trace the session has left that still takes the records that started in it. */
interface DrainingTrace {
  session: TraceSession;
  link: TraceLink;
  /** After this the trace is closed whatever is still open in it. */
  deadline: number;
}

type SendResult =
  | { kind: 'ok'; body?: unknown }
  /** The server refused the content; sending it again cannot succeed. */
  | { kind: 'drop'; status: number }
  /** The trace session is no longer accepted; a new one is needed. */
  | { kind: 'session' }
  /** Tracing is off for this app, or the app may not trace. */
  | { kind: 'stop'; status: number }
  | { kind: 'retry'; retryAfterMs?: number };

const encoder = new TextEncoder();
const sizeOf = (record: PendingRecord): number => encoder.encode(JSON.stringify(record)).length;
/** Room for the trace id added to each record at send time, and the array punctuation. */
const PER_RECORD_OVERHEAD = 48;
/** Room for the attribute a record gets when it cannot be filed in the trace it started in. */
const MOVED_RECORD_OVERHEAD = 32;
const sized = (record: PendingRecord): Sized => ({
  record,
  bytes: sizeOf(record) + PER_RECORD_OVERHEAD + (record.traceId ? MOVED_RECORD_OVERHEAD : 0),
});

/**
 * Sends span records to the Apps server's trace routes. Records wait in memory until a user is
 * signed in and the server has issued a trace session; a failed send is retried with a growing
 * wait, and the oldest records are dropped once too many wait. Nothing here throws to the caller.
 */
export class TraceSender {
  private readonly options: TraceSenderOptions;
  private pending: Sized[] = [];
  private pendingBytes = 0;
  private droppedCount = 0;
  private session?: TraceSession;
  /** The trace the session filled and left, while records that started in it may still arrive. */
  private draining?: DrainingTrace;
  private drainTimer?: ReturnType<typeof setTimeout>;
  /** Whether the root record has been written in the current server trace. */
  private rootWritten = false;
  /** Records the server accepted in the current trace. */
  private sentInTrace = 0;
  private traceSequence = 0;
  private previousTraceId?: string;
  /** The trace the session left; the next trace's root names it as the previous one. */
  private leftTraceId?: string;
  private bearer?: string;
  private sending = false;
  private isStopped = false;
  private attempts = 0;
  /** Whether the unreachable server was already reported; cleared by the next answer from it. */
  private unreachableReported = false;
  private retryTimer?: ReturnType<typeof setTimeout>;

  constructor(options: TraceSenderOptions) {
    this.options = options;
  }

  /** Records dropped so far because too many were waiting or the server kept refusing them. */
  get dropped(): number {
    return this.droppedCount;
  }

  /** Where the current trace sits among the session's traces; the root record carries it. */
  get link(): TraceLink {
    return { sequence: this.traceSequence, ...(this.previousTraceId ? { previousTraceId: this.previousTraceId } : {}) };
  }

  /** Whether the server said this app cannot be traced; nothing is kept or sent after that. */
  get stopped(): boolean {
    return this.isStopped;
  }

  /** Adds records to the wait list and sends when nothing holds a send back. */
  enqueue(records: PendingRecord[]): void {
    if (this.isStopped) return;
    for (const record of records) {
      const item = sized(record);
      this.pending.push(item);
      this.pendingBytes += item.bytes;
    }
    while (this.pendingBytes > TRACE_LIMITS.MAX_PENDING_BYTES && this.pending.length > 0) {
      this.pendingBytes -= this.pending.shift()!.bytes;
      this.droppedCount++;
    }
    void this.flush();
  }

  /** Sends what waits, a batch at a time. A send already running, or a retry wait, makes this a no-op. */
  async flush(): Promise<void> {
    if (this.isStopped || this.sending || this.retryTimer !== undefined) return;
    this.sending = true;
    try {
      while (!this.isStopped && (this.pending.length > 0 || !this.rootWritten || this.drainingIsDone())) {
        const session = await this.ensureSession();
        if (!session) return;

        if (this.draining) {
          const outcome = await this.serveDraining(this.draining);
          if (outcome === 'wait') return;
          if (outcome === 'sent') continue;
        }

        if (this.sentInTrace >= this.maxRecordsPerTrace && this.pending.length > 0) {
          if (!(await this.leaveFullTrace(session))) return;
          continue;
        }

        const batch = this.takeBatch();
        const records = this.rootWritten ? batch : [this.sizedRoot(), ...batch];
        if (records.length === 0) return;

        const result = await this.post(TRACE_ENDPOINTS.SPANS, session, records);
        if (result.kind === 'ok') {
          this.rootWritten = true;
          this.sentInTrace += records.length;
          this.attempts = 0;
          continue;
        }
        if (!this.settle(result, batch)) return;
      }
    } catch (error) {
      warnTracing('sending records failed', error);
    } finally {
      this.sending = false;
    }
  }

  /**
   * Last send as the page goes away: the given records first, then as many waiting ones as fit.
   * Uses keepalive so the browser finishes the request after the page is gone. Synchronous, and
   * skipped when no trace session exists yet. The trace the session left gets its end. Nothing is
   * sent after it.
   */
  close(finalRecords: PendingRecord[]): void {
    if (this.isStopped) return;
    const draining = this.draining;
    // A full trace stays the current trace until the next one exists. A refused one does not.
    const current = this.session ?? (draining && draining.session.traceId === this.leftTraceId ? draining.session : undefined);
    if (!this.bearer || (!current && !draining)) {
      this.stop();
      return;
    }
    try {
      if (current) this.sendOnClose(this.bearer, current, this.closingBatch(finalRecords));
      // The trace the session left gets its end in a send of its own, unless the final records went to it and end it themselves.
      if (draining && current !== draining.session && this.options.closedRootRecord) {
        this.sendOnClose(this.bearer, draining.session, [sized(this.options.closedRootRecord(draining.link))]);
      }
    } catch (error) {
      warnTracing('the last send as the page closed failed', error);
    }
    this.stop();
  }

  /** The final records, then as many waiting ones as fit in one keepalive request. */
  private closingBatch(finalRecords: PendingRecord[]): Sized[] {
    const records: Sized[] = finalRecords.map(sized);
    let bytes = records.reduce((total, item) => total + item.bytes, 0);
    while (
      this.pending.length > 0 &&
      records.length < TRACE_LIMITS.MAX_RECORDS_PER_BATCH &&
      bytes + this.pending[0].bytes <= TRACE_LIMITS.KEEPALIVE_MAX_BYTES
    ) {
      const next = this.pending.shift()!;
      this.pendingBytes -= next.bytes;
      bytes += next.bytes;
      records.push(next);
    }
    return records;
  }

  private sendOnClose(token: string, session: TraceSession, records: Sized[]): void {
    void fetch(this.url(TRACE_ENDPOINTS.SPANS), {
      method: 'POST',
      keepalive: true,
      headers: this.headers(token, session),
      body: this.body(records, session),
    }).catch((error: unknown) => warnTracing('the last send as the page closed failed', error));
  }

  /** Stops timers and forgets what waits. */
  shutdown(): void {
    this.stop();
  }

  /** The server refused tracing for this page: say why once, so an app that set `sessionTracing` can tell, then stop. */
  private refused(status: number): void {
    if (this.isStopped) return;
    warnTracing('the server refused to record this session, so nothing more is recorded on this page', refusalReason(status));
    this.stop();
  }

  private stop(): void {
    if (this.isStopped) return;
    this.isStopped = true;
    this.pending = [];
    this.pendingBytes = 0;
    if (this.retryTimer !== undefined) clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    if (this.drainTimer !== undefined) clearTimeout(this.drainTimer);
    this.drainTimer = undefined;
    if (this.session || this.draining) this.options.onTraceId(undefined);
    this.session = undefined;
    this.draining = undefined;
    try {
      this.options.onStop?.();
    } catch (error) {
      warnTracing('could not stop recording', error);
    }
  }

  /** Applies a failed send. Returns true when the loop may carry on with the next batch. */
  private settle(result: Exclude<SendResult, { kind: 'ok' }>, batch: Sized[]): boolean {
    if (result.kind === 'stop') {
      this.refused(result.status);
      return false;
    }
    if (result.kind === 'drop') {
      // A refused batch may have held the root record; it is not offered again, or the loop would not end.
      this.rootWritten = true;
      this.droppedCount += batch.length;
      return true;
    }
    if (result.kind === 'session') this.forgetRefusedSession();

    // The count is cleared only by a send that succeeds, so the wait stays long while the server is down.
    this.attempts++;
    if (this.attempts >= TRACE_RETRY.MAX_ATTEMPTS) {
      this.droppedCount += batch.length;
    } else {
      this.putBack(batch);
    }
    this.scheduleRetry(result.kind === 'retry' ? result.retryAfterMs : undefined);
    return false;
  }

  private get maxRecordsPerTrace(): number {
    return this.options.maxRecordsPerTrace ?? TRACE_LIMITS.MAX_RECORDS_PER_TRACE;
  }

  /**
   * The trace is full: the session leaves it and the next send starts a new trace whose root names
   * this one. The full trace stays the current one for calls until the new trace exists, and stays
   * open for the records that started in it; see {@link serveDraining}. What else waits goes to the
   * new trace. Returns false when an older trace still has to be closed first and that must wait.
   */
  private async leaveFullTrace(session: TraceSession): Promise<boolean> {
    // Two traces filled within one drain time: the older one is closed now.
    if (this.draining && !(await this.closeDraining(this.draining))) return false;
    this.draining = { session, link: this.link, deadline: Date.now() + TRACE_LIMITS.TRACE_DRAIN_MAX_MS };
    this.leftTraceId = session.traceId;
    this.session = undefined;
    this.rootWritten = false;
    this.drainTimer = setTimeout(() => {
      this.drainTimer = undefined;
      void this.flush();
    }, TRACE_LIMITS.TRACE_DRAIN_MAX_MS);
    return true;
  }

  /** Whether nothing more can arrive for the trace the session left, or its time is up. */
  private drainingIsDone(): boolean {
    const draining = this.draining;
    if (!draining) return false;
    if (Date.now() >= draining.deadline) return true;
    const traceId = draining.session.traceId;
    return (this.options.openIn?.(traceId) ?? 0) === 0 && !this.pending.some((item) => item.record.traceId === traceId);
  }

  /**
   * Sends the records that started in the trace the session left to that trace, and closes it once
   * nothing more can arrive. Answers `sent` after a write, `idle` when there was nothing to do, and
   * `wait` when sending has to stop for now.
   */
  private async serveDraining(draining: DrainingTrace): Promise<'sent' | 'idle' | 'wait'> {
    const traceId = draining.session.traceId;
    const late = this.take((item) => item.record.traceId === traceId, TRACE_LIMITS.MAX_RECORDS_PER_BATCH, 0);
    if (late.length > 0) {
      const result = await this.post(TRACE_ENDPOINTS.SPANS, draining.session, late);
      if (result.kind === 'ok') {
        this.attempts = 0;
        return 'sent';
      }
      if (result.kind === 'session') {
        // Its trace session ended early. The records go to the current trace, which says where they started.
        this.putBack(late);
        this.dropDraining();
        this.options.onTraceRefused?.(traceId);
        return 'sent';
      }
      if (result.kind === 'stop') {
        this.refused(result.status);
        return 'wait';
      }
      if (result.kind === 'drop') {
        this.droppedCount += late.length;
        return 'sent';
      }
      this.attempts++;
      if (this.attempts >= TRACE_RETRY.MAX_ATTEMPTS) this.droppedCount += late.length;
      else this.putBack(late);
      this.scheduleRetry(result.retryAfterMs);
      return 'wait';
    }
    if (!this.drainingIsDone()) return 'idle';
    return (await this.closeDraining(draining)) ? 'sent' : 'wait';
  }

  /** Writes the end of the trace the session left. Returns false when the write has to be tried again later. */
  private async closeDraining(draining: DrainingTrace): Promise<boolean> {
    const closing = this.options.closedRootRecord?.(draining.link);
    if (closing) {
      const result = await this.post(TRACE_ENDPOINTS.SPANS, draining.session, [sized(closing)]);
      if (result.kind === 'stop') {
        this.refused(result.status);
        return false;
      }
      if (result.kind === 'retry') {
        this.attempts++;
        // The end of a trace is not worth holding the session's records back for ever.
        if (this.attempts < TRACE_RETRY.MAX_ATTEMPTS) {
          this.scheduleRetry(result.retryAfterMs);
          return false;
        }
      }
      if (result.kind === 'ok') this.attempts = 0;
    }
    this.dropDraining();
    return true;
  }

  private dropDraining(): void {
    this.draining = undefined;
    if (this.drainTimer !== undefined) clearTimeout(this.drainTimer);
    this.drainTimer = undefined;
  }

  /** The server no longer takes the current trace session: calls go unlinked until a new trace exists. */
  private forgetRefusedSession(): void {
    const refused = this.session?.traceId;
    if (refused) this.leftTraceId = refused;
    this.session = undefined;
    this.rootWritten = false;
    this.options.onTraceId(undefined);
    if (refused) this.options.onTraceRefused?.(refused);
  }

  private scheduleRetry(retryAfterMs?: number): void {
    const ceiling = Math.min(TRACE_RETRY.MAX_DELAY_MS, TRACE_RETRY.MIN_DELAY_MS * 2 ** Math.min(20, Math.max(0, this.attempts - 1)));
    const backoff = ceiling / 2 + Math.random() * (ceiling / 2);
    const delay = Math.min(TRACE_RETRY.MAX_DELAY_MS, Math.max(backoff, retryAfterMs ?? 0));
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      void this.flush();
    }, delay);
  }

  private sizedRoot(): Sized {
    return sized(this.options.rootRecord());
  }

  /**
   * Takes the next batch for the current trace off the wait list: under the record and size limits,
   * smaller while hidden. Records that started in the trace the session left wait for that trace.
   */
  private takeBatch(): Sized[] {
    // One slot and one record's room are kept for the root record. A batch never takes the trace past its limit.
    const roomInTrace = this.maxRecordsPerTrace - this.sentInTrace - (this.rootWritten ? 0 : 1);
    const maxRecords = Math.max(1, Math.min(TRACE_LIMITS.MAX_RECORDS_PER_BATCH - 1, roomInTrace));
    const drainingTraceId = this.draining?.session.traceId;
    return this.take((item) => drainingTraceId === undefined || item.record.traceId !== drainingTraceId, maxRecords, this.rootWritten ? 0 : this.sizedRoot().bytes);
  }

  /** Takes the first waiting records that match, oldest first, under the given count and the size limit. */
  private take(matches: (item: Sized) => boolean, maxRecords: number, reservedBytes: number): Sized[] {
    const maxBytes = this.options.isHidden?.() ? TRACE_LIMITS.KEEPALIVE_MAX_BYTES : TRACE_LIMITS.MAX_BATCH_BYTES;
    const batch: Sized[] = [];
    const rest: Sized[] = [];
    let bytes = reservedBytes;
    let full = false;
    for (const item of this.pending) {
      if (full || !matches(item)) {
        rest.push(item);
      } else if (batch.length >= maxRecords || (batch.length > 0 && bytes + item.bytes > maxBytes)) {
        full = true;
        rest.push(item);
      } else {
        bytes += item.bytes;
        batch.push(item);
      }
    }
    this.pending = rest;
    this.pendingBytes -= batch.reduce((total, item) => total + item.bytes, 0);
    return batch;
  }

  private putBack(batch: Sized[]): void {
    this.pending.unshift(...batch);
    this.pendingBytes += batch.reduce((total, item) => total + item.bytes, 0);
  }

  private async ensureSession(): Promise<TraceSession | undefined> {
    let token: string;
    try {
      token = await this.options.getToken();
    } catch {
      return undefined;
    }
    if (!token) return undefined;
    this.bearer = token;
    if (this.session) return this.session;

    const sessionBody = this.options.appSystemName ? JSON.stringify({ appSystemName: this.options.appSystemName }) : undefined;
    const result = await this.request(TRACE_ENDPOINTS.SESSIONS, this.headers(token), sessionBody, false);
    if (result.kind === 'ok') {
      const session = parseSession(result.body);
      if (session) {
        this.session = session;
        this.rootWritten = false;
        this.sentInTrace = 0;
        // The link moves with the session: until now the trace that was left was still the current one.
        this.traceSequence++;
        this.previousTraceId = this.leftTraceId;
        this.leftTraceId = undefined;
        if (session.app) this.options.onTraceId(session.traceId, session.app);
        else this.options.onTraceId(session.traceId);
        return session;
      }
      // The answer can hold the session token, so only its shape is reported.
      warnTracing('the server sent no usable trace session, so recording stopped', describeSessionAnswer(result.body));
      this.stop();
      return undefined;
    }
    // A refused session start is never a reason to start another straight away.
    if (result.kind === 'stop' || result.kind === 'drop') {
      this.refused(result.status);
      return undefined;
    }
    this.attempts++;
    this.scheduleRetry(result.kind === 'retry' ? result.retryAfterMs : undefined);
    return undefined;
  }

  private post(path: string, session: TraceSession, records: Sized[]): Promise<SendResult> {
    const bytes = records.reduce((total, item) => total + item.bytes, 0);
    const keepalive = Boolean(this.options.isHidden?.()) && bytes <= TRACE_LIMITS.KEEPALIVE_MAX_BYTES;
    return this.request(path, this.headers(this.bearer!, session), this.body(records, session), keepalive);
  }

  private async request(path: string, headers: Record<string, string>, body: string | undefined, keepalive: boolean): Promise<SendResult> {
    let response: Response;
    try {
      response = await fetch(this.url(path), { method: 'POST', headers, body, keepalive });
    } catch (error) {
      this.reportUnreachable(error);
      return { kind: 'retry' };
    }
    this.unreachableReported = false;
    if (response.ok) {
      return { kind: 'ok', body: await response.json().catch(() => undefined) };
    }
    if (response.status === 401) return path === TRACE_ENDPOINTS.SPANS ? { kind: 'session' } : { kind: 'retry' };
    if (TRACE_RETRY.STATUS_CODES.includes(response.status)) {
      return { kind: 'retry', retryAfterMs: parseRetryAfter(response.headers.get('Retry-After')) };
    }
    // 403: not a coded app's user token. 404: tracing is off. 409: the deployment is ambiguous.
    if (response.status === 403 || response.status === 404 || response.status === 409) return { kind: 'stop', status: response.status };
    return { kind: 'drop', status: response.status };
  }

  /**
   * Reports that the server could not be reached, once per outage, so a network that stays down
   * does not fill the console. Only the error's class is shown: its message can quote the address.
   */
  private reportUnreachable(error: unknown): void {
    if (this.unreachableReported) return;
    this.unreachableReported = true;
    warnTracing('the trace server could not be reached; records are kept and sent again later', error instanceof Error ? error.name : typeof error);
  }

  private url(path: string): string {
    return `${this.options.appsBaseUrl}/${path}`;
  }

  private headers(token: string, session?: TraceSession): Record<string, string> {
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': CONTENT_TYPES.JSON,
      ...(this.options.folderKey ? { [FOLDER_KEY]: this.options.folderKey } : {}),
      ...(session ? { [UIPATH_TRACE_SESSION]: session.token } : {}),
    };
  }

  private body(records: Sized[], session: TraceSession): string {
    return JSON.stringify(records.map(({ record }): SpanRecord => filedIn(record, session.traceId)));
  }
}

/**
 * The record as it is filed in the given trace. One that started in another trace, which can no
 * longer be written to, says which: its request named that trace, so what the server recorded for
 * it sits there.
 */
function filedIn(record: PendingRecord, traceId: string): SpanRecord {
  if (!record.traceId || record.traceId === traceId) return { ...record, traceId };
  return {
    ...record,
    traceId,
    attributes: { ...record.attributes, [TRACE_ATTRIBUTES.SESSION_STARTED_IN_TRACE_ID]: record.traceId },
  };
}

function parseSession(body: unknown): TraceSession | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { traceId, sessionToken, appId, appVersion } = body as Record<string, unknown>;
  if (typeof traceId !== 'string' || !/^[0-9a-f]{32}$/.test(traceId)) return undefined;
  if (typeof sessionToken !== 'string' || sessionToken.length === 0) return undefined;
  const app = typeof appId === 'string' ? { appId, ...(typeof appVersion === 'string' ? { appVersion } : {}) } : undefined;
  return { traceId, token: sessionToken, ...(app ? { app } : {}) };
}

/** What a refusal means, for the warning. Only the status: the answer's body is never shown. */
function refusalReason(status: number): string {
  switch (status) {
    case 403:
      return '403: the signed-in token is not a coded app user token';
    case 404:
      return '404: session tracing is not turned on for this app or organization, or the app is not a deployed coded app';
    case 409:
      return '409: the server could not tell which deployed app this is; check that the page carries its app system name';
    default:
      return `${status}: the server did not accept the request`;
  }
}

/** Shape of a session answer for a warning: never its values, which include the session token. */
function describeSessionAnswer(body: unknown): { traceIdIsString: boolean; hasSessionToken: boolean } {
  const fields = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  return { traceIdIsString: typeof fields.traceId === 'string', hasSessionToken: fields.sessionToken !== undefined };
}
