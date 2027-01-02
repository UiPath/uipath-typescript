/**
 * Internal link between the session helpers and the local robot. Not exported from the helpers index, so none of
 * it is public API.
 */
import type { ExchangeEventHelper } from './exchange-event-helper';
import type { SessionEventHelper } from './session-event-helper';
import type { ToolCallEventHelper } from './tool-call-event-helper';

/**
 * How the local robot takes part in exchanges this client starts and ends, so apps keep using
 * `session.startExchange()` and `exchange.sendExchangeEnd()`. Set by `startSession({ localRobot: true })`.
 */
export interface LocalRobotSessionHooks {
  /** Fields to add to the start of an exchange this client starts; synchronous, so it reports the last check. */
  exchangeStartOptions(): { localRobotAvailable?: true };
  /** Called after this client starts an exchange. */
  exchangeStarted(exchange: ExchangeEventHelper): void;
  /** Called before this client ends an exchange, so open local robot tool calls end first. */
  exchangeEnding(exchange: ExchangeEventHelper): void;
  /** Called before this client ends the session. */
  sessionEnding(): void;
  /** Whether the local robot is sending this tool call's end, which the app's end handlers should also receive. */
  isLocalRobotEnd(toolCall: ToolCallEventHelper): boolean;
  /** Whether the local robot runs this tool call, so only it may end the call. */
  runsToolCall(toolCall: ToolCallEventHelper): boolean;
}

const sessionHooks = new WeakMap<SessionEventHelper, LocalRobotSessionHooks>();

/** The session's local robot hooks, when it was started with `localRobot: true` in a browser. */
export function getLocalRobotHooks(session: SessionEventHelper): LocalRobotSessionHooks | undefined {
  return sessionHooks.get(session);
}

export function setLocalRobotHooks(session: SessionEventHelper, hooks: LocalRobotSessionHooks): void {
  sessionHooks.set(session, hooks);
}
