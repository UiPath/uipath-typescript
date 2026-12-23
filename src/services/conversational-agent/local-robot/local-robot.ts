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
import { AssistantStatus } from './assistant';
import type { LocalRun } from './robot-runner';
import { LocalRunOutcome, RobotRunner } from './robot-runner';

const LOG_PREFIX = '[local-robot]';

const DEFAULT_LOGGER: LocalRobotLogger = {
  info: () => undefined,
  warn: (message, details) => console.warn(`${LOG_PREFIX} ${message}`, details ?? '')
};

/** A local robot tool call this client still owes an end for. */
interface OpenToolCall extends LocalRun {
  toolCall: ToolCallStream;
  exchange: ExchangeStream;
  /** Set once this client ended the tool call, or the agent did */
  ended: boolean;
}

/**
 * Runs the agent's RPA process tools on the user's local robot (UiPath Assistant) in this browser. See
 * {@link LocalRobot} for what it does with each local robot tool call.
 *
 * Returns a helper that does nothing when `hasLocalRobotTools` isn't `true` or when not running in a browser, so it
 * is safe to call for every agent. Robot.js is loaded only when a local robot tool call actually runs.
 *
 * @param session - The conversation session to run local robot tool calls for
 * @param options - The agent's `hasLocalRobotTools` flag and an optional logger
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
    // Diagnostics only: losing a message is better than failing the tool call. The native console, not the app's
    // logger, so this can't loop.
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
    exchange.sendExchangeEnd(endEvent);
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
        queueMicrotask(() => this.unsubscribers.forEach(unsubscribe => unsubscribe()));
      })
    ];
  }

  async exchangeOptions(): Promise<LocalRobotExchangeOptions> {
    if (this.disposed) return {};
    // A refused connection fails at once, so this adds no noticeable delay when Assistant isn't running.
    const status = await this.runner.checkAssistant('exchange start');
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
    exchange.sendExchangeEnd(endEvent);
  }

  cancelAll(): void {
    this.cancel([ ...this.openToolCalls.values() ]);
  }

  dispose(): void {
    if (this.disposed) return;
    this.cancelAll();
    this.disposed = true;
    this.unsubscribers.forEach(unsubscribe => unsubscribe());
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
    exchange.onMessageStart(message => {
      message.onToolCallStart(toolCall => this.onToolCallStart(toolCall, exchange));
    });
    // The agent ended the exchange (an exchange this client ends goes through endExchange instead).
    exchange.onExchangeEnd(() => {
      const calls = [ ...this.openToolCalls.values() ].filter(call => call.exchange === exchange);
      this.abandon(calls, `exchange ${exchange.exchangeId} ended`);
    });
  }

  private onToolCallStart(toolCall: ToolCallStream, exchange: ExchangeStream): void {
    const start = toolCall.startEventMaybe;
    const localExecution = start?.localExecution;
    if (this.disposed || !start?.isClientSideTool || !localExecution || this.handledToolCalls.has(toolCall)) return;
    this.handledToolCalls.add(toolCall);

    const call: OpenToolCall = { toolCall, exchange, cancelled: false, ended: false };
    this.logger.info(`Local robot tool call started: ${start.toolName} (${toolCall.toolCallId})`, { ...localExecution });

    toolCall.onToolCallEnd(() => {
      if (call.ended) return; // this client's own end, echoed back
      // The agent ended it (for example, it gave up waiting): stop the job and ignore its result.
      this.abandon([ call ], `the agent ended tool call ${toolCall.toolCallId}`);
    });

    toolCall.onExecutingToolCall(event => {
      // Also skip once the helper is disposed: a call still waiting for confirmation wasn't open yet when dispose
      // cancelled the open calls, so approving it later must not start a job. (After endExchange the session drops
      // the exchange's late events, so they never get here.)
      if (call.ended || this.disposed || this.openToolCalls.has(toolCall)) return;
      // Tracked from executingToolCall, which comes only after any confirmation is approved: a declined call never
      // runs, so Stop must not send it a cancelled end. Calls awaiting confirmation are left to the app's own UI.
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
        this.end(call, { output: error instanceof Error ? error.message : String(error), isError: true });
      }).catch((error: unknown) => {
        // The handlers above don't throw; this only keeps a surprise from becoming an unhandled rejection.
        this.logger.warn(`Handling the local result of ${toolCall.toolCallId} failed`, { error });
      });
    });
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
