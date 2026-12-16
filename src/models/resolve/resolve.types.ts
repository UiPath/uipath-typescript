import { UiPathError } from '@/core/errors';

/** Cancel local work without closing the server conversation. */
export interface ResolveOptions {
  /** Aborts requests and sleeps. */
  signal?: AbortSignal;
}

/** Start a published agent. */
export interface ResolveCreateRequest {
  /** Published agent GUID. */
  agentId: string;
}

/** A reviewed input. Retain the same pair until acknowledged. */
export interface ResolveSendRequest {
  /** Nonblank input of at most 32,000 characters. */
  text: string;
  /** Fresh crypto.randomUUID() per user submission. */
  idempotencyKey: string;
}

/** Time limits for a single wait. */
export interface ResolveWaitOptions extends ResolveOptions {
  /** Polling budget in milliseconds, default 60,000. A final status check follows it. */
  timeoutMs?: number;
}

/** Durable acknowledgement, independent of turn completion. */
export type ResolveReceipt = {
  /** Stable message GUID. */
  messageId: string;
  /** Input sequence to poll. */
  seq: number;
  /** Whether this key had already committed. */
  deduplicated: boolean;
};

/** A source approved for display. */
export type ResolveSource = {
  /** Marker in the source list. */
  marker: string;
  /** Display title. */
  title: string;
  /** Optional source link. */
  url?: string;
  /** Page in the source document. */
  pageNumber?: string | number | null;
  /** Quoted matching passage. */
  excerpt?: string | null;
};

/** Attribution for one passage of the assistant reply. */
export type ResolveCitation = {
  /** Citation identifier. */
  citationId: string;
  /** Position in the displayed text. */
  offset: number;
  /** Public sources. */
  sources: ResolveSource[];
};

/** A user-visible transcript entry. */
export type ResolveMessage = {
  /** Stable message GUID. */
  id: string;
  /** Increasing sequence within this conversation. */
  seq: number;
  /** Speaker. */
  role: 'user' | 'assistant';
  /** Display text, including any redaction applied by Resolve. */
  content: string;
  /** Public references. */
  citations: ResolveCitation[];
  /** Server creation timestamp. */
  createdTime: string;
};

/** Progress of the requested user message. */
export type ResolveTurn = {
  /** Input sequence. */
  since: number;
  /** Only settled turns can be read as complete. */
  state: 'pending' | 'running' | 'settled' | 'stalled';
};

/** Resume a timed-out wait with the same sequence. Inspect a stalled turn before submitting new text. */
export class ResolveRecoveryError extends UiPathError {
  /** @internal */
  constructor(public readonly seq: number, public readonly reason: 'timeout' | 'stalled') {
    super('ResolveRecoveryError', { message: 'Resolve turn ' + reason });
  }
}
