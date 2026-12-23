import type {
  ExchangeStream,
  LocalRobot,
  LocalRobotExchangeOptions,
  LocalRobotLogger,
  LocalRobotOptions,
  LocalRobotStartExchangeOptions,
  LocalRobotUnavailableOutput,
  SessionStream,
  ExchangeEndEvent,
  ToolCallEndEvent,
  ToolCallStream
} from '@/models/conversational-agent';
import { LOCAL_ROBOT_UNAVAILABLE_CODE } from '@/models/conversational-agent/conversations/conversations.constants';
import { LOCAL_ROBOT_LOG_PREFIX } from '@/utils/constants/local-robot';
import { AssistantStatus } from './assistant';
import type { LocalRun } from './robot-runner';
import { errorMessage, LocalRunOutcome, RobotRunner } from './robot-runner';

const DEFAULT_LOGGER: LocalRobotLogger = {
  info: () => undefined,
  warn: (message, details) => console.warn(`${LOCAL_ROBOT_LOG_PREFIX} ${message}`, details ?? '')
};

/** A local robot tool call this client still owes an end for. */
interface OpenToolCall extends LocalRun {
  toolCall: ToolCallStream;
  exchange: ExchangeStream;
  /** Set once this client ended the tool call, or the agent did */
  ended: boolean;
}

/**
 * Runs the agent's process tools on the user's local robot (UiPath Assistant) in this browser. See
 * {@link LocalRobot} for what it does with each local robot tool call.
 *
 * Returns a helper that does nothing when `hasLocalRobotTools` isn't `true` or when not running in a browser, so it
 * is safe to call for every agent. Robot.js is loaded only when a local robot tool call actually runs. It is an
 * optional peer dependency, so apps that use this helper install `@uipath/robot` themselves.
 *
 * @param session - The conversation session to run local robot tool calls for
 * @param options - The agent's `hasLocalRobotTools` flag, an optional logger, and an optional `onToolCallEnd` callback
 *   for each tool call end the helper sends
 * @returns The {@link LocalRobot} helper
 *
 * @example
 * ```typescript
 * import { enableLocalRobot } from '@uipath/uipath-typescript/local-robot';
 *
 * const robot = enableLocalRobot(session, { hasLocalRobotTools: agent.hasLocalRobotTools });
 * const exchange = await robot.startExchange();
 * // Stop: cancels open local robot tool calls, then ends the exchange
 * robot.endExchange(exchange);
 * ```
 */
export function enableLocalRobot(session: SessionStream, options: LocalRobotOptions = {}): LocalRobot {
  const inBrowser = typeof window !== 'undefined' && typeof fetch === 'function';
  if (options.hasLocalRobotTools !== true || !inBrowser) return new DisabledLocalRobot(session);
  return new LocalRobotSession(session, safeLogger(options.logger ?? DEFAULT_LOGGER), options.onToolCallEnd);
}

/** Wraps the app's logger so a logger that throws can't break a run or cause an unhandled rejection. */
function safeLogger(logger: LocalRobotLogger): LocalRobotLogger {
  return {
    info: (message, details) => logSafely(() => logger.info(message, details)),
    warn: (message, details) => logSafely(() => logger.warn(message, details))
  };
}

function logSafely(log: () => void): void {
  try {
    log();
  } catch (error) {
    // The native console, so a failing app logger can't loop.
    console.warn(error);
  }
}

class DisabledLocalRobot implements LocalRobot {
  readonly enabled = false;

  constructor(private readonly session: SessionStream) {}

  async exchangeOptions(): Promise<LocalRobotExchangeOptions> {
    return {};
  }

  async startExchange(options?: LocalRobotStartExchangeOptions): Promise<ExchangeStream> {
    return this.session.startExchange(options);
  }

  endExchange(exchange: ExchangeStream, endEvent?: ExchangeEndEvent): void {
    if (!exchange.ended) exchange.sendExchangeEnd(endEvent);
  }

  cancelAll(): void {
    // Nothing runs locally.
  }

  dispose(): void {
    // Nothing to release.
  }
}

class LocalRobotSession implements LocalRobot {
  readonly enabled = true;

  private readonly runner: RobotRunner;
  private readonly watchedExchanges = new WeakSet<ExchangeStream>();
  private readonly handledToolCalls = new WeakSet<ToolCallStream>();
  // Keyed by stream, not toolCallId: the protocol only makes a toolCallId unique within its message.
  private readonly openToolCalls = new Map<ToolCallStream, OpenToolCall>();
  private readonly unsubscribers: Array<() => void>;
  // The handlers registered on each watched exchange and its messages and tool calls, removed when the exchange
  // ends or the helper is disposed, so the session's streams don't keep the helper alive.
  private readonly exchangeUnsubscribers = new Map<ExchangeStream, Array<() => void>>();
  private disposed = false;

  constructor(
    private readonly session: SessionStream,
    private readonly logger: LocalRobotLogger,
    private readonly onToolCallEnd?: (toolCall: ToolCallStream, endEvent: ToolCallEndEvent) => void
  ) {
    this.runner = new RobotRunner(logger);
    this.unsubscribers = [
      // Covers exchanges the agent starts, and with echo sessions also the ones this client starts.
      session.onExchangeStart(exchange => this.watch(exchange)),
      session.onSessionEnd(() => {
        // The session is gone, so the tool calls can't be ended any more; only their jobs are stopped.
        this.abandon([ ...this.openToolCalls.values() ], 'the session ended');
        this.disposed = true;
        // Unsubscribing right away would splice the handler list the session is iterating.
        queueMicrotask(() => {
          this.unsubscribers.forEach(unsubscribe => unsubscribe());
          this.releaseAll();
        });
      })
    ];
  }

  async exchangeOptions(): Promise<LocalRobotExchangeOptions> {
    if (this.disposed) return {};
    // A refused connection fails at once, so this adds no noticeable delay when Assistant isn't running.
    const status = await this.runner.checkAssistant('exchange start');
    // Disposed during the check: no one would run this exchange's local robot tool calls.
    if (this.disposed) return {};
    // Also when the site isn't approved yet: the consent prompt shows only once a tool actually runs locally.
    return status === AssistantStatus.NotRunning ? {} : { localRobotAvailable: true };
  }

  async startExchange(options?: LocalRobotStartExchangeOptions): Promise<ExchangeStream> {
    const exchange = this.session.startExchange({ ...options, ...await this.exchangeOptions() });
    this.watch(exchange);
    return exchange;
  }

  endExchange(exchange: ExchangeStream, endEvent?: ExchangeEndEvent): void {
    // The server ignores events for an exchange after it ends, so the cancelled ends must go out first.
    this.cancel([ ...this.openToolCalls.values() ].filter(call => call.exchange === exchange));
    if (!exchange.ended) exchange.sendExchangeEnd(endEvent);
    // Deferred, in case this runs inside one of the exchange's handlers.
    queueMicrotask(() => this.release(exchange));
  }

  cancelAll(): void {
    this.cancel([ ...this.openToolCalls.values() ]);
  }

  dispose(): void {
    if (this.disposed) return;
    this.cancelAll();
    this.disposed = true;
    // Deferred, in case this runs inside one of the session's handlers.
    queueMicrotask(() => {
      this.unsubscribers.forEach(unsubscribe => unsubscribe());
      this.releaseAll();
    });
  }

  private cancel(calls: OpenToolCall[]): void {
    if (calls.length === 0) return;
    this.logger.info(`Cancelling ${calls.length} open local robot tool call(s)`);
    for (const call of calls) {
      call.cancelled = true;
      this.end(call, { cancelled: true });
      void this.runner.stop(call);
    }
  }

  /** Stops the calls' local jobs without ending the calls, for when the server would drop their ends. */
  private abandon(calls: OpenToolCall[], why: string): void {
    if (calls.length === 0) return;
    this.logger.info(`Stopping ${calls.length} local robot job(s): ${why}`);
    for (const call of calls) {
      call.ended = true;
      call.cancelled = true;
      this.openToolCalls.delete(call.toolCall);
      void this.runner.stop(call);
    }
  }

  private watch(exchange: ExchangeStream): void {
    if (this.disposed || this.watchedExchanges.has(exchange)) return;
    this.watchedExchanges.add(exchange);
    const unsubscribers: Array<() => void> = [];
    this.exchangeUnsubscribers.set(exchange, unsubscribers);
    unsubscribers.push(exchange.onMessageStart(message => {
      unsubscribers.push(message.onToolCallStart(toolCall => this.onToolCallStart(toolCall, exchange, unsubscribers)));
    }));
    // The agent ended the exchange (an exchange this client ends goes through endExchange instead).
    unsubscribers.push(exchange.onExchangeEnd(() => {
      const calls = [ ...this.openToolCalls.values() ].filter(call => call.exchange === exchange);
      this.abandon(calls, `exchange ${exchange.exchangeId} ended`);
      // Unsubscribing right away would splice the handler list the exchange is iterating.
      queueMicrotask(() => this.release(exchange));
    }));
  }

  /** Removes the handlers registered for an exchange. */
  private release(exchange: ExchangeStream): void {
    this.exchangeUnsubscribers.get(exchange)?.forEach(unsubscribe => unsubscribe());
    this.exchangeUnsubscribers.delete(exchange);
  }

  private releaseAll(): void {
    [ ...this.exchangeUnsubscribers.keys() ].forEach(exchange => this.release(exchange));
  }

  private onToolCallStart(toolCall: ToolCallStream, exchange: ExchangeStream, unsubscribers: Array<() => void>): void {
    const start = toolCall.startEventMaybe;
    const localExecution = start?.localExecution;
    if (this.disposed || !start?.isClientSideTool || !localExecution || this.handledToolCalls.has(toolCall)) return;
    this.handledToolCalls.add(toolCall);

    const call: OpenToolCall = { toolCall, exchange, cancelled: false, ended: false };
    this.logger.info(`Local robot tool call started: ${start.toolName} (${toolCall.toolCallId})`, { ...localExecution });

    unsubscribers.push(toolCall.onToolCallEnd(() => {
      if (call.ended) return; // this client's own end, echoed back
      // The agent ended it (for example, it gave up waiting): stop the job and ignore its result.
      this.abandon([ call ], `the agent ended tool call ${toolCall.toolCallId}`);
    }));

    unsubscribers.push(toolCall.onExecutingToolCall(event => {
      // A call approved after dispose must not start a job.
      if (call.ended || this.disposed || this.openToolCalls.has(toolCall)) return;
      // Open only once approved, so Stop sends no end for a call still awaiting confirmation.
      this.openToolCalls.set(toolCall, call);
      const input = event.input ?? start.input ?? {};
      void this.runner.run(localExecution, input, call).then(result => {
        if (call.ended) {
          this.logger.info(`Tool call ${toolCall.toolCallId} already ended; ignoring the local ${result.outcome} result`);
          return;
        }
        switch (result.outcome) {
          case LocalRunOutcome.Completed:
            this.end(call, { output: result.output });
            break;
          case LocalRunOutcome.Failed:
            this.end(call, { output: result.output, isError: true });
            break;
          case LocalRunOutcome.Cancelled:
            this.end(call, { cancelled: true });
            break;
          case LocalRunOutcome.Fallback: {
            const output: LocalRobotUnavailableOutput = { code: LOCAL_ROBOT_UNAVAILABLE_CODE, reason: result.reason };
            this.logger.info(`${localExecution.processName} can't start locally (${output.reason}); asking the agent to run it on the server`);
            this.end(call, { output: { ...output }, isError: true, localExecutionUnavailable: true });
            break;
          }
        }
      }, (error: unknown) => {
        // Not expected: the runner turns failures into results. End the call so the conversation doesn't hang.
        this.logger.warn(`Local run of ${localExecution.processName} threw`, { error });
        this.end(call, { output: errorMessage(error), isError: true });
      }).catch((error: unknown) => {
        // The handlers above don't throw; this only keeps a surprise from becoming an unhandled rejection.
        this.logger.warn(`Handling the local result of ${toolCall.toolCallId} failed`, { error });
      });
    }));
  }

  /** Sends this client's single end for a local robot tool call. */
  private end(call: OpenToolCall, endEvent: ToolCallEndEvent): void {
    if (call.ended) return;
    call.ended = true;
    this.openToolCalls.delete(call.toolCall);
    if (call.toolCall.ended || call.exchange.ended) {
      // The exchange ended first (for example, Stop without cancelAll); the server would drop this end.
      this.logger.warn(`Exchange or tool call ${call.toolCall.toolCallId} already ended; not sending its end`);
      return;
    }
    try {
      call.toolCall.sendToolCallEnd(endEvent);
    } catch (error) {
      this.logger.warn(`Couldn't end tool call ${call.toolCall.toolCallId}`, { error });
      return;
    }
    if (!this.onToolCallEnd) return;
    try {
      this.onToolCallEnd(call.toolCall, endEvent);
    } catch (error) {
      this.logger.warn(`onToolCallEnd threw for tool call ${call.toolCall.toolCallId}`, { error });
    }
  }
}
