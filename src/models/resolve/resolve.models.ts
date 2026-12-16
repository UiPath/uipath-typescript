import type {
  ResolveCreateRequest, ResolveMessage, ResolveOptions, ResolveReceipt, ResolveSendRequest,
  ResolveTurn, ResolveWaitOptions
} from './resolve.types';

/** An ID and operations bound to that ID. */
export interface ResolveConversation {
  /** Save this ID to reopen the conversation with the same identity. */
  readonly id: string;
  /**
   * Submit text and return its durable receipt.
   * @param request - Reviewed text and a stable UUID v4 retry key.
   * @param options - Cancellation and applicable wait settings.
   * @returns A {@link ResolveReceipt} with the input sequence to poll.
   */
  send(request: ResolveSendRequest, options?: ResolveOptions): Promise<ResolveReceipt>;
  /**
   * Read every visible entry in order.
   * @param options - Cancellation and applicable wait settings.
   * @returns An array of {@link ResolveMessage} entries in sequence order.
   */
  history(options?: ResolveOptions): Promise<ResolveMessage[]>;
  /**
   * Check the turn for this input sequence.
   * @param seq - Sequence returned by send.
   * @param options - Cancellation and applicable wait settings.
   * @returns A {@link ResolveTurn} describing the current state of the input.
   */
  turn(seq: number, options?: ResolveOptions): Promise<ResolveTurn>;
  /**
   * Wait until settled and read this input's assistant messages.
   * @param seq - Sequence returned by send.
   * @param options - Cancellation and applicable wait settings.
   * @returns An array of assistant {@link ResolveMessage} entries for this turn.
   */
  waitForReplies(seq: number, options?: ResolveWaitOptions): Promise<ResolveMessage[]>;
  /**
   * Resume the most recent user turn without submitting it again.
   * @param options - Cancellation and applicable wait settings.
   * @returns An array of assistant {@link ResolveMessage} entries for the resumed turn.
   */
  resume(options?: ResolveWaitOptions): Promise<ResolveMessage[]>;
  /**
   * Erase the server conversation.
   * @param options - Cancellation and applicable wait settings.
   */
  delete(options?: ResolveOptions): Promise<void>;
}

/** Resolve conversations authorized for the current app and signed-in user. */
export interface ResolveServiceModel {
  /**
   * Start a published conversation and obtain its handle.
   * @param request - Agent to start.
   * @param options - Local cancellation.
   * @returns A {@link ResolveConversation} whose ID can be saved before first use.
   * @example
   * ```typescript
   * const chat = await resolve.create({ agentId });
   * const receipt = await chat.send({ text, idempotencyKey: crypto.randomUUID() });
   * const replies = await chat.waitForReplies(receipt.seq);
   * ```
   */
  create(request: ResolveCreateRequest, options?: ResolveOptions): Promise<ResolveConversation>;
  /**
   * Bind an existing ID locally. Resolve authorizes each operation at the server.
   * @param id - Previously saved conversation ID.
   * @returns A {@link ResolveConversation} for the saved ID.
   * @example
   * ```typescript
   * const chat = resolve.open(id);
   * const messages = await chat.history();
   * await chat.resume({ signal });
   * ```
   */
  open(id: string): ResolveConversation;
}
