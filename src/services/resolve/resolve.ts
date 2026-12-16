import { NetworkError, UiPathError, ServerError, ValidationError } from '@/core/errors';
import { track } from '@/core/telemetry';
import type { RetryOptions } from '@/models/common/http.types';
import { ResolveRecoveryError } from '@/models/resolve/resolve.types';
import type {
  ResolveCreateRequest, ResolveMessage, ResolveSource, ResolveCitation, ResolveOptions,
  ResolveReceipt, ResolveSendRequest, ResolveTurn, ResolveWaitOptions,
} from '@/models/resolve/resolve.types';
import type { ResolveConversation, ResolveServiceModel } from '@/models/resolve/resolve.models';
import { BaseService } from '@/services/base';
import { RESOLVE_ENDPOINTS as routes } from '@/utils/constants/endpoints';
import { GUID_REGEX } from '@/utils/validation/guid';
import { delayBeforeRetry } from '@/utils/http/fetch-with-retry';

const RETRY = { maxRetries: 2, maxRetryAfterMs: 5000 };
const SEND_RETRY: RetryOptions = { ...RETRY, retryMethods: ['POST'] };
const UUID_V4_VARIANT_REGEX = /[89ab]/i;
const SOURCE_PROTOCOLS = ['http:', 'https:'];
const POLL_INTERVAL = 750;
const REQUEST_TIMEOUT = 15000;
const RETRYABLE_REQUEST = { timeoutMs: 5000, bufferResponseBody: true, retry: RETRY };

class InvalidResponse extends UiPathError {
  constructor() {
    super('ResolveResponseError', { message: 'Invalid Resolve response' });
  }
}

function valid(value: unknown): asserts value {
  if (!value) throw new InvalidResponse();
}

function record(value: unknown): asserts value is Record<string, unknown> {
  valid(value && typeof value === 'object' && !Array.isArray(value));
}

const guid = (v: unknown): v is string => typeof v === 'string' && GUID_REGEX.test(v);
const sequence = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;

function source(raw: unknown): ResolveSource {
  record(raw);
  const { marker, title, url, pageNumber, excerpt } = raw;
  valid(typeof marker === 'string' && typeof title === 'string');
  if (url !== undefined) {
    valid(typeof url === 'string');
    try {
      valid(SOURCE_PROTOCOLS.includes(new URL(url).protocol));
    } catch {
      throw new InvalidResponse();
    }
  }
  valid(pageNumber == null || typeof pageNumber === 'string' || typeof pageNumber === 'number');
  valid(excerpt == null || typeof excerpt === 'string');
  return { marker, title, url, pageNumber, excerpt };
}

function citation(raw: unknown): ResolveCitation {
  record(raw);
  const { citationId, offset, sources } = raw;
  valid(typeof citationId === 'string' && typeof offset === 'number' && Number.isSafeInteger(offset) && offset >= 0);
  valid(Array.isArray(sources));
  return { citationId, offset, sources: sources.map(source) };
}

function message(raw: unknown): ResolveMessage {
  record(raw);
  const { id, seq, role, content, createdAt, citations } = raw;
  valid(guid(id) && sequence(seq) && (role === 'assistant' || role === 'user'));
  valid(typeof content === 'string' && typeof createdAt === 'string' && Number.isFinite(Date.parse(createdAt)));
  valid(Array.isArray(citations));
  return { id, seq, role, content, createdTime: createdAt, citations: citations.map(citation) };
}

class RequestDeadline extends NetworkError {}

async function bounded<T>(signal: AbortSignal | undefined, work: (signal: AbortSignal) => Promise<T>, ms = REQUEST_TIMEOUT): Promise<T> {
  if (signal?.aborted) throw signal.reason;
  const controller = new AbortController();
  const cancel = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new RequestDeadline({ message: 'Resolve request timed out' })), ms);
  try {
    return await Promise.race([
      work(controller.signal),
      new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true })),
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

/** Text conversations with published Resolve agents. */
export class ResolveService extends BaseService implements ResolveServiceModel {
  @track('Resolve.Create')
  async create({ agentId }: ResolveCreateRequest, options: ResolveOptions = {}): Promise<ResolveConversation> {
    if (!guid(agentId)) throw new ValidationError({ message: 'Invalid agent ID' });
    const { data } = await bounded(options.signal, signal => this.post<unknown>(routes.CREATE(agentId), {}, { signal, expectedStatus: 201 }));
    record(data);
    valid(guid(data.conversationId));
    return this.open(data.conversationId);
  }

  open(id: string): ResolveConversation {
    if (!guid(id)) throw new ValidationError({ message: 'Invalid conversation ID' });
    return {
      id,
      send: (request, options) => this.sendMessage(id, request, options),
      history: options => this.history(id, options),
      turn: (seq, options) => this.turn(id, seq, options),
      waitForReplies: (seq, options) => this.waitForReplies(id, seq, options),
      resume: options => this.resume(id, options),
      delete: options => this.erase(id, options),
    };
  }

  @track('Resolve.Send')
  private async sendMessage(id: string, request: ResolveSendRequest, options: ResolveOptions = {}): Promise<ResolveReceipt> {
    const { text, idempotencyKey } = request;
    if (typeof text !== 'string' || !text.trim() || text.length > 32000 || !guid(idempotencyKey)
      || idempotencyKey[14] !== '4' || !UUID_V4_VARIANT_REGEX.test(idempotencyKey[19])) {
      throw new ValidationError({ message: 'Use nonblank text up to 32000 characters and a UUID v4 retry key' });
    }
    const { data } = await bounded(options.signal, signal => this.post<unknown>(routes.MESSAGES(id),
      { text, idempotencyKey }, { ...RETRYABLE_REQUEST, signal, expectedStatus: 202, retry: SEND_RETRY }));
    record(data);
    const { messageId, seq, deduplicated } = data;
    valid(guid(messageId) && sequence(seq) && typeof deduplicated === 'boolean');
    return { messageId, seq, deduplicated };
  }

  @track('Resolve.Turn')
  private turn(id: string, seq: number, options?: ResolveOptions): Promise<ResolveTurn> {
    return this.readTurn(id, seq, options);
  }

  private async readTurn(id: string, seq: number, options: ResolveOptions = {}, ms = REQUEST_TIMEOUT): Promise<ResolveTurn> {
    if (!sequence(seq)) throw new ValidationError({ message: 'Invalid input sequence' });
    const { data } = await bounded(options.signal, signal => this.get<unknown>(routes.TURN(id),
      { ...RETRYABLE_REQUEST, params: { since: seq }, signal }), ms);
    record(data);
    const { state, since } = data;
    valid(since === seq && (state === 'pending' || state === 'running' || state === 'settled' || state === 'stalled'));
    return { state, since };
  }

  @track('Resolve.History')
  private history(id: string, options?: ResolveOptions): Promise<ResolveMessage[]> {
    return this.readMessages(id, options);
  }

  private async readMessages(id: string, options: ResolveOptions = {}, after?: number): Promise<ResolveMessage[]> {
    const path = after === undefined ? routes.MESSAGES(id) : routes.REPLIES(id);
    const rows: ResolveMessage[] = [];
    let cursor: number | undefined;
    let previous = after ?? 0;
    for (let page = 0; page < 200; page++) {
      const response = await bounded(options.signal, signal => this.get<unknown>(path, { ...RETRYABLE_REQUEST, signal, params: { cursor, after } }));
      const data = response.data;
      record(data);
      valid(Array.isArray(data.messages) && data.messages.length <= 50);
      for (const raw of data.messages) {
        const row = message(raw);
        valid(row.seq > previous && (after === undefined || row.role === 'assistant'));
        previous = row.seq;
        rows.push(row);
      }
      if (data.nextCursor === null) return rows;
      valid(data.messages.length > 0 && data.nextCursor === previous);
      cursor = previous;
    }
    throw new ServerError({ message: 'Resolve history exceeded the page limit' });
  }

  @track('Resolve.WaitForReplies')
  private waitForReplies(id: string, seq: number, options?: ResolveWaitOptions): Promise<ResolveMessage[]> {
    return this.pollForReplies(id, seq, options);
  }

  private async pollForReplies(id: string, seq: number, options: ResolveWaitOptions = {}): Promise<ResolveMessage[]> {
    const { timeoutMs = 60000, signal } = options;
    if (!Number.isFinite(timeoutMs) || timeoutMs < 0 || timeoutMs > 600000) {
      throw new ValidationError({ message: 'Use a wait budget between 0 and 600000 ms' });
    }
    let nextPoll = Date.now();
    const deadline = nextPoll + timeoutMs;
    for (;;) {
      const now = Date.now();
      if (now < nextPoll) {
        await delayBeforeRetry(nextPoll - now, signal);
        continue;
      }
      const remaining = deadline - now;
      const finalCheck = remaining <= 0;
      const turn = await this.readTurn(id, seq, options, finalCheck ? REQUEST_TIMEOUT : Math.min(remaining, REQUEST_TIMEOUT))
        .catch((error: unknown) => {
          if (signal?.aborted || !(error instanceof RequestDeadline)) throw error;
          if (finalCheck) throw new ResolveRecoveryError(seq, 'timeout');
          return null;
        });
      if (!turn) continue;
      if (turn.state === 'settled') return this.readMessages(id, options, seq);
      if (turn.state === 'stalled') throw new ResolveRecoveryError(seq, 'stalled');
      if (finalCheck) throw new ResolveRecoveryError(seq, 'timeout');
      nextPoll = Math.min(deadline, Date.now() + POLL_INTERVAL);
    }
  }

  @track('Resolve.Resume')
  private async resume(id: string, options: ResolveWaitOptions = {}): Promise<ResolveMessage[]> {
    const rows = await this.readMessages(id, options);
    for (let index = rows.length - 1; index >= 0; index--) {
      if (rows[index].role === 'user') return this.pollForReplies(id, rows[index].seq, options);
    }
    return [];
  }

  @track('Resolve.Delete')
  private async erase(id: string, options: ResolveOptions = {}): Promise<void> {
    const { data } = await bounded(options.signal, signal => this.delete<unknown>(routes.CONVERSATION(id), { signal, expectedStatus: 204 }));
    valid(data === undefined);
  }
}
