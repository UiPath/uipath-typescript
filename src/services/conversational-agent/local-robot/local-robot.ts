import type {
  ExchangeStream,
  LocalRobotUnavailableOutput,
  ToolCallEndEvent,
  ToolCallStream
} from '@/models/conversational-agent';
import { LOCAL_ROBOT_UNAVAILABLE_CODE } from '@/models/conversational-agent/conversations/conversations.constants';
import type { ExchangeEventHelper } from '@/services/conversational-agent/helpers/exchange-event-helper';
import type { SessionLocalRobotHooks } from '@/services/conversational-agent/helpers/local-robot-hooks';
import { getLocalRobotHooks, setLocalRobotHooks } from '@/services/conversational-agent/helpers/local-robot-hooks';
import type { SessionEventHelper } from '@/services/conversational-agent/helpers/session-event-helper';
import type { ToolCallEventHelper } from '@/services/conversational-agent/helpers/tool-call-event-helper';
import { LOCAL_ROBOT_LOG_PREFIX } from '@/utils/constants/local-robot';
import { isBrowser } from '@/utils/platform';
import { AssistantStatus } from './assistant';
import type { LocalRobotLogger, LocalRun } from './robot-runner';
import { errorMessage, LocalRunOutcome, RobotRunner } from './robot-runner';

// Routine progress goes to console.debug, which browsers hide unless verbose logging is on.
const DEFAULT_LOGGER: LocalRobotLogger = {
  info: (message, details) => console.debug(`${LOCAL_ROBOT_LOG_PREFIX} ${message}`, details ?? ''),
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
 * Runs the session's local robot tool calls on the user's UiPath Assistant, for
 * `startSession({ localRobot: true })`. Does nothing outside a browser.
 *
 * @param session - The session to run local robot tool calls for
 * @param logger - Receives diagnostic messages; for tests
 * @internal
 */
export function enableLocalRobot(session: SessionEventHelper, logger: LocalRobotLogger = DEFAULT_LOGGER): void {
  if (!isBrowser || getLocalRobotHooks(session)) return;
  setLocalRobotHooks(session, new LocalRobotSession(session, safeLogger(logger)));
}

/** Wraps the logger so a logger that throws can't break a run or cause an unhandled rejection. */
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
    // The native console, so a failing logger can't loop.
    console.warn(error);
  }
}

class LocalRobotSession implements SessionLocalRobotHooks {
  private readonly runner: RobotRunner;
  private readonly watchedExchanges = new WeakSet<ExchangeStream>();
  private readonly handledToolCalls = new WeakSet<ToolCallStream>();
  /** Tool calls whose end this object is sending, so the app's end handlers receive it too. */
  private readonly sendingEnds = new WeakSet<ToolCallStream>();
  // Keyed by stream, not toolCallId: the protocol only makes a toolCallId unique within its message.
  private readonly openToolCalls = new Map<ToolCallStream, OpenToolCall>();
  private readonly unsubscribers: Array<() => void>;
  // The handlers registered on each watched exchange and its messages and tool calls, removed when the exchange
  // ends or the session ends, so the session's streams don't keep this object alive.
  private readonly exchangeUnsubscribers = new Map<ExchangeStream, Array<() => void>>();
  /** The last Assistant check's answer; exchange starts are synchronous, so they use it. */
  private assistantAvailable = false;
  private assistantCheck: Promise<void> | undefined;
  private disposed = false;

  constructor(
    session: SessionEventHelper,
    private readonly logger: LocalRobotLogger
  ) {
    this.runner = new RobotRunner(logger);
    // Back from another window, such as after starting Assistant: check again before the next message.
    const onFocus = () => this.checkAssistant('window focus');
    globalThis.addEventListener?.('focus', onFocus);
    this.unsubscribers = [
      () => globalThis.removeEventListener?.('focus', onFocus),
      // Covers exchanges the agent starts, and with echo sessions also the ones this client starts.
      session.onExchangeStart(exchange => this.watch(exchange)),
      session.onSessionEnd(() => {
        // The server ended the session, so the tool calls can't be ended any more; only their jobs are stopped.
        this.abandon([ ...this.openToolCalls.values() ], 'the session ended');
        this.dispose();
      })
    ];
    this.checkAssistant('session start');
  }

  exchangeStartOptions(): { localRobotAvailable?: true } {
    if (this.disposed) return {};
    const available = this.assistantAvailable;
    // For the next exchange. A stale answer is safe: if Assistant closed since, the tool call falls back to the server.
    this.checkAssistant('exchange start');
    return available ? { localRobotAvailable: true } : {};
  }

  exchangeStarted(exchange: ExchangeEventHelper): void {
    this.watch(exchange);
  }

  exchangeEnding(exchange: ExchangeEventHelper): void {
    this.cancel([ ...this.openToolCalls.values() ].filter(call => call.exchange === exchange));
    // Deferred, in case this runs inside one of the exchange's handlers.
    queueMicrotask(() => this.release(exchange));
  }

  isLocalRobotEnd(toolCall: ToolCallEventHelper): boolean {
    return this.sendingEnds.has(toolCall);
  }

  sessionEnding(): void {
    this.cancel([ ...this.openToolCalls.values() ]);
    this.dispose();
  }

  /** Refreshes the cached Assistant status, one check at a time. */
  private checkAssistant(context: string): void {
    if (this.disposed || this.assistantCheck) return;
    // A refused connection fails at once; a check never throws.
    this.assistantCheck = this.runner.checkAssistant(context).then(status => {
      // Also when the site isn't approved yet: the consent prompt shows only once a tool actually runs locally.
      this.assistantAvailable = status !== AssistantStatus.NotRunning;
    }, (error: unknown) => {
      this.logger.warn('Assistant check failed', { error });
      this.assistantAvailable = false;
    }).finally(() => {
      this.assistantCheck = undefined;
    });
  }

  private dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    // Deferred: unsubscribing right away would splice a handler list the session may be iterating.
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
    // The agent ended the exchange (an exchange this client ends goes through exchangeEnding instead).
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
      // The agent ended the exchange or tool call first; the server would drop this end.
      this.logger.warn(`Exchange or tool call ${call.toolCall.toolCallId} already ended; not sending its end`);
      return;
    }
    // Also runs the app's onToolCallEnd handlers, which would otherwise miss this end without echo.
    this.sendingEnds.add(call.toolCall);
    try {
      call.toolCall.sendToolCallEnd(endEvent);
    } catch (error) {
      // Sending failed, or an app onToolCallEnd handler threw after the end went out.
      this.logger.warn(`Ending tool call ${call.toolCall.toolCallId} threw`, { error });
    }
  }
}
