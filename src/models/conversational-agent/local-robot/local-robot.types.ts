/**
 * Types for running an agent's RPA process tools on the user's local robot (UiPath Assistant).
 *
 * The helper that implements {@link LocalRobot} is browser-only and lives in its own subpath,
 * `@uipath/uipath-typescript/local-robot`, so the main entry never loads Robot.js.
 */

import type {
  ExchangeEndEvent,
  ExchangeStartEvent,
  ToolCallEndEvent
} from '@/models/conversational-agent/conversations/types/events/protocol.types';
import type { ExchangeStream } from '@/models/conversational-agent/conversations/types/events/exchange.types';
import type { ToolCallStream } from '@/models/conversational-agent/conversations/types/events/tool-call.types';

/**
 * Receives the local robot helper's diagnostic messages. `console` satisfies this interface.
 */
export interface LocalRobotLogger {
  /**
   * Called for routine progress: Assistant checks, process starts, results
   * @param message - What happened
   * @param details - Values that help diagnose it, such as durations and status codes
   */
  info(message: string, details?: Record<string, unknown>): void;
  /**
   * Called when something unexpected happened that the helper recovered from
   * @param message - What happened
   * @param details - Values that help diagnose it, such as the error
   */
  warn(message: string, details?: Record<string, unknown>): void;
}

/**
 * Options for `enableLocalRobot`.
 */
export interface LocalRobotOptions {
  /**
   * The agent's `hasLocalRobotTools` flag, from `conversationalAgent.getById()`. When it is not
   * `true` the helper does nothing: it never contacts Assistant and never loads Robot.js.
   */
  hasLocalRobotTools?: boolean;
  /**
   * Receives the helper's diagnostic messages. Defaults to sending warnings to `console.warn`
   * and dropping info messages. Pass `console` to see everything.
   */
  logger?: LocalRobotLogger;
  /**
   * Called after the helper ends a local robot tool call: with its output, its error,
   * `localExecutionUnavailable: true` or `cancelled: true`. Use it to complete the tool call in your UI.
   *
   * The helper, not your app, sends these ends, and the server does not send a client its own
   * events back unless the session was started with `echo: true`. Without this callback your
   * `onToolCallEnd` listener never sees them, so a tool call card would stay "running". It is not
   * called for ends the agent sends; your normal `toolCall.onToolCallEnd` listener receives those.
   *
   * @param toolCall - The local robot tool call that ended
   * @param endEvent - The end event the helper sent
   */
  onToolCallEnd?: (toolCall: ToolCallStream, endEvent: ToolCallEndEvent) => void;
}

/**
 * Exchange start fields set by {@link LocalRobot.exchangeOptions}.
 */
export interface LocalRobotExchangeOptions extends Pick<ExchangeStartEvent, 'localRobotAvailable'> {}

/**
 * Options for {@link LocalRobot.startExchange}: the same as `session.startExchange()`.
 */
export interface LocalRobotStartExchangeOptions extends ExchangeStartEvent {
  /** Exchange ID to use. Generated when omitted. */
  exchangeId?: string;
  /** Custom properties for the exchange's event helper, as in `session.startExchange()`. */
  properties?: Record<string, unknown>;
}

/**
 * Runs an agent's RPA process tools on the user's local robot (UiPath Assistant), returned by
 * `enableLocalRobot` from `@uipath/uipath-typescript/local-robot`. Browser only.
 *
 * ## enableLocalRobot()
 *
 * `enableLocalRobot(session, options?)` takes the {@link SessionStream} to run local robot tool calls
 * for and optional {@link LocalRobotOptions}, and returns a `LocalRobot`. When `hasLocalRobotTools`
 * isn't `true`, or when not running in a browser, the returned helper does nothing
 * ({@link LocalRobot.enabled} is `false`) and its methods behave like the plain session and
 * exchange methods, so it is safe to call for every agent. Robot.js is loaded only when a local
 * robot tool call actually runs.
 *
 * It is exported only from the `@uipath/uipath-typescript/local-robot` subpath, so apps that don't
 * use it, and Node.js, never load Robot.js.
 *
 * ## What it does
 *
 * Local robot tool calls are client-side tool calls the server marks with
 * {@link ToolCallStartEvent.localExecution}. The server sends them only in exchanges started with
 * {@link ExchangeStartEvent.localRobotAvailable} set to `true`. For each one, the helper:
 *
 * - runs the process on the local robot and ends the tool call with its output, or with the error
 *   when the process started and failed;
 * - ends it with {@link ToolCallEndEvent.localExecutionUnavailable} set to `true` when the process couldn't be
 *   started locally (Assistant not running, the user didn't allow this site, or the process isn't
 *   on the robot), so the agent runs it on the server in a new, ordinary server-side tool call;
 * - ends it with `cancelled: true` when you stop the response with {@link LocalRobot.endExchange}.
 *
 * When the agent ends the tool call or its exchange, or the session ends, the helper stops the
 * local job and sends nothing, as the server would drop the end. Robot.js stops jobs by process, so
 * stopping one also stops other running jobs of the same process.
 *
 * Your own client-side tool handling should skip tool calls that have `localExecution`.
 *
 * @example Running local robot tool calls
 * ```typescript
 * import { enableLocalRobot } from '@uipath/uipath-typescript/local-robot';
 *
 * const agent = await conversationalAgent.getById(<agentId>, <folderId>);
 * const session = conversation.startSession();
 * const robot = enableLocalRobot(session, { hasLocalRobotTools: agent.hasLocalRobotTools });
 *
 * session.onSessionStarted(async () => {
 *   // Instead of session.startExchange(): checks Assistant and sets localRobotAvailable
 *   const exchange = await robot.startExchange();
 *   await exchange.sendMessageWithContentPart({ data: 'Create the invoice for ACME' });
 * });
 * ```
 *
 * @example Stopping a response
 * ```typescript
 * // Instead of exchange.sendExchangeEnd(): cancels open local robot tool calls first
 * robot.endExchange(exchange);
 * ```
 */
export interface LocalRobot {
  /** `false` when the helper does nothing: the agent has no local robot tools, or this isn't a browser */
  readonly enabled: boolean;

  /**
   * Checks whether Assistant is running and returns the exchange start fields to send.
   * Returns `{ localRobotAvailable: true }` when Assistant answers, otherwise `{}`. The check never
   * shows Assistant's consent prompt and takes at most a few seconds.
   *
   * Prefer {@link LocalRobot.startExchange}. Use this only with a session started with
   * `echo: true`, where the helper also sees exchanges you start with `session.startExchange()`.
   *
   * @returns The {@link LocalRobotExchangeOptions} to spread into `session.startExchange()`
   *
   * @example
   * ```typescript
   * const exchange = session.startExchange({ ...await robot.exchangeOptions() });
   * ```
   */
  exchangeOptions(): Promise<LocalRobotExchangeOptions>;

  /**
   * Starts an exchange like `session.startExchange()`, adding `localRobotAvailable: true` when
   * Assistant is running, and runs the local robot tool calls the agent sends in it.
   *
   * @param options - The same options as `session.startExchange()`
   * @returns The started {@link ExchangeStream}
   *
   * @example
   * ```typescript
   * const exchange = await robot.startExchange({ clientSideTools: [{ name: 'get_user_location' }] });
   * ```
   */
  startExchange(options?: LocalRobotStartExchangeOptions): Promise<ExchangeStream>;

  /**
   * Ends an exchange, for example when the user stops a response. Use it instead of
   * `exchange.sendExchangeEnd()`.
   *
   * The server ignores events for an exchange after it has ended, so open client-side tool calls
   * must be ended before the exchange. This ends the exchange's running local robot tool calls
   * with `cancelled: true` and stops their jobs on the local robot, then sends the exchange end.
   * A result the robot returns afterwards is ignored.
   *
   * @param exchange - The exchange to end
   * @param endEvent - Optional exchange end event to send
   *
   * @example
   * ```typescript
   * robot.endExchange(exchange);
   * ```
   */
  endExchange(exchange: ExchangeStream, endEvent?: ExchangeEndEvent): void;

  /**
   * Ends every running local robot tool call, in all exchanges, with `cancelled: true` and stops
   * its job on the local robot. A result the robot returns afterwards is ignored. To stop a
   * response, prefer {@link LocalRobot.endExchange}, which also ends the exchange in the right order.
   *
   * @example
   * ```typescript
   * robot.cancelAll();
   * ```
   */
  cancelAll(): void;

  /**
   * Cancels open local robot tool calls and stops listening to the session. The helper also stops
   * its local jobs and stops listening on its own when the session ends.
   *
   * @example
   * ```typescript
   * robot.dispose();
   * conversation.endSession();
   * ```
   */
  dispose(): void;
}
