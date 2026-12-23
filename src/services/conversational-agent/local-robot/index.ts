/**
 * Local Robot Module (browser only)
 *
 * Runs a conversational agent's process tools on the user's local robot (UiPath Assistant) through Robot.js.
 * Kept in its own subpath so the SDK's main entry, and Node.js users, never load Robot.js.
 *
 * Robot.js is an optional peer dependency: apps that use this subpath install it themselves.
 *
 * ```bash
 * npm install @uipath/robot
 * ```
 *
 * @example
 * ```typescript
 * import { enableLocalRobot } from '@uipath/uipath-typescript/local-robot';
 *
 * const robot = enableLocalRobot(session, { hasLocalRobotTools: agent.hasLocalRobotTools });
 * const exchange = await robot.startExchange();
 * ```
 *
 * @module
 */

export { enableLocalRobot } from './local-robot';

export type {
  LocalRobot,
  LocalRobotExchangeOptions,
  LocalRobotLogger,
  LocalRobotOptions,
  LocalRobotStartExchangeOptions,
  LocalExecution,
  LocalRobotUnavailableOutput
} from '@/models/conversational-agent';
export { LOCAL_ROBOT_UNAVAILABLE_CODE } from '@/models/conversational-agent/conversations/conversations.constants';
export { LocalRobotUnavailableReason } from '@/models/conversational-agent/conversations/types/events/protocol.types';
