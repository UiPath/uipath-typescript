/**
 * Types for Agent Service
 */

import { PackageType } from '../../common/types';

export { PackageType };

// ==================== Agent Types ====================

/**
 * Starting prompt configuration for an agent
 */
export interface AgentStartingPrompt {
  /** The prompt text displayed to the user */
  displayPrompt: string;
  /** The actual prompt sent when selected */
  actualPrompt: string;
  /** Unique identifier for the prompt */
  id: string;
}

/**
 * Agent appearance configuration
 */
export interface AgentAppearance {
  /** Welcome title displayed to users */
  welcomeTitle?: string;
  /** Welcome description displayed to users */
  welcomeDescription?: string;
  /** Starting prompts for users to choose from */
  startingPrompts?: AgentStartingPrompt[];
}

/**
 * Raw API response for getting all agents
 */
export interface RawAgentGetResponse {
  /** Unique ID of the agent */
  id: number;
  /** Display name of the agent */
  name: string;
  /** Agent description */
  description: string;
  /** Process version */
  processVersion: string;
  /** Process key identifier (a dotted-path string like `Solution.Package.Agent`) */
  processKey: string;
  /** GUID key of the agent release */
  releaseKey?: string;
  /** Folder ID */
  folderId: number;
  /** Feed ID */
  feedId: string;
  /** Creation timestamp */
  createdTime?: string;
  /** Orchestrator process type of the release (e.g. `Agent`, `Flow`). Same values as {@link PackageType}. */
  processType?: PackageType;
}

/**
 * Raw API response for getting a single agent by ID - includes appearance configuration
 */
export interface RawAgentGetByIdResponse extends RawAgentGetResponse {
  /** Agent appearance configuration */
  appearance?: AgentAppearance;
  /** True when at least one of the agent's tools may run on the user's local robot (UiPath Assistant). */
  hasLocalRobotTools?: boolean;
}
