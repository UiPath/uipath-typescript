/**
 * Maestro Cases Types
 * Types and interfaces for Maestro case management
 */

import { GetTopRunCountResponse, GetTopDurationResponse, GetTopFaultedCountResponse } from './insights.types';

/**
 * Optional filters for {@link CasesServiceModel.getAll}.
 * All fields are optional — pass any combination to narrow the returned case processes.
 */
export interface CaseGetAllOptions {
  /** Filter by case process key */
  processKey?: string;
  /** Filter by package identifier */
  packageId?: string;
  /** Only include case processes with instances started at or after this time */
  startTime?: Date;
  /** Only include case processes with instances started at or before this time */
  endTime?: Date;
}

/**
 * Case information with instance statistics
 */
export interface CaseGetAllResponse {
  /** Unique key identifying the case process */
  processKey: string;
  /** Package identifier */
  packageId: string;
  /** Case name */
  name: string;
  /** Folder key of the folder where case process is located */
  folderKey: string;
  /** Name of the folder where case process is located */
  folderName: string;
  /** Available package versions */
  packageVersions: string[];
  /** Total number of versions */
  versionCount: number;
  /** Case instance count - pending */
  pendingCount: number;
  /** Case instance count - running */
  runningCount: number;
  /** Case instance count - completed */
  completedCount: number;
  /** Case instance count - paused */
  pausedCount: number;
  /** Case instance count - cancelled */
  cancelledCount: number;
  /** Case instance count - faulted */
  faultedCount: number;
  /** Case instance count - retrying */
  retryingCount: number;
  /** Case instance count - resuming */
  resumingCount: number;
  /** Case instance count - pausing */
  pausingCount: number;
  /** Case instance count - canceling */
  cancelingCount: number;
}

/**
 * Response for a single entry in top cases by run count
 */
export interface CaseGetTopRunCountResponse extends GetTopRunCountResponse {
  /** Human-readable case name */
  name: string;
}

/**
 * Response for a single entry in top cases by failure count
 */
export interface CaseGetTopFaultedCountResponse extends GetTopFaultedCountResponse {
  /** Human-readable case name */
  name: string;
}

/**
 * Response for a single entry in top cases by duration
 */
export interface CaseGetTopDurationResponse extends GetTopDurationResponse {
  /** Human-readable case name */
  name: string;
}

/**
 * Options for getting the variable definitions of a case process.
 */
export interface CaseGetVariableDefinitionsOptions {
  /** Published version to read. Defaults to the version whose definitions were saved last. */
  packageVersion?: string;
}

/**
 * Definition of one tracked variable.
 */
export interface CaseVariableDefinition {
  /** Type name in lower case, such as "string" or "number" */
  variableType: string;
  /** Element that sets the variable */
  elementId: string;
}

/**
 * Variables tracked for one published version of a case process.
 */
export interface CaseGetVariableDefinitionsResponse {
  processKey: string;
  packageVersion: string;
  /** When the definitions were last saved, in UTC */
  eventTime: string;
  /** Definitions keyed by variable name */
  variables: Record<string, CaseVariableDefinition>;
}
