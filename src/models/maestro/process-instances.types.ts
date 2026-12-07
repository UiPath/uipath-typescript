/**
 * Process Instance Types
 * Types and interfaces for Maestro process instance management
 */

import { PaginationOptions } from "../../utils/pagination";
import { InstanceGetVariablesOptions, InstanceGetVariablesResponse } from "./instance-variables.types";
import { InstanceStatus } from "./common.types";

/**
 * Response for getting a single process instance
 */
export interface RawProcessInstanceGetResponse {
  instanceId: string;
  packageKey: string;
  packageId: string;
  packageVersion: string;
  latestRunId: string;
  latestRunStatus: string;
  processKey: string;
  folderKey: string;
  userId: number;
  instanceDisplayName: string;
  startedByUser: string;
  source: string;
  creatorUserKey: string;
  startedTime: string;
  completedTime: string | null;
  instanceRuns: ProcessInstanceRun[];
}


/**
 * Query options for getting process instances
 */
export interface ProcessInstanceGetAllOptions {
  packageId?: string;
  packageVersion?: string;
  processKey?: string;
  errorCode?: string;
}

/**
 * Query options for getting process instances with pagination support
 */
export type ProcessInstanceGetAllWithPaginationOptions = ProcessInstanceGetAllOptions & PaginationOptions;

/**
 * Request for process instance operations (cancel, pause, resume)
 */
export interface ProcessInstanceOperationOptions {
  comment?: string;
}

/**
 * Response from PIMS operations (cancel, pause, resume)
 */
export interface ProcessInstanceOperationResponse {
  instanceId: string;
  status: string;
}

/**
 * Response for process instance execution history
 */
export interface ProcessInstanceExecutionHistoryResponse {
  id: string;
  traceId: string;
  parentId: string | null;
  name: string;
  startedTime: string;
  endTime: string | null;
  attributes: string | null;
  updatedTime: string;
  expiredTime: string | null;
  // TO Do: Add status and attributes interface
}

/**
 * Process Instance run
 */
export interface ProcessInstanceRun {
  runId: string;
  status: string;
  startedTime: string;
  completedTime: string;
}

export type BpmnXmlString = string;

/**
 * Response for getting global variables for process instance
 */
export interface ProcessInstanceGetVariablesResponse extends InstanceGetVariablesResponse {}

/**
 * Options for getting global variables
 */
export interface ProcessInstanceGetVariablesOptions extends InstanceGetVariablesOptions {}

/**
 * Response a process instance returns to the user who started it
 *
 * @internal
 */
export interface ProcessInstanceGetResponseResponse {
  /** Current status of the process instance */
  instanceStatus: InstanceStatus;
  /**
   * Response the process author chose to return, with the fields the author defined.
   * null when the instance has not produced a response, which can be permanent.
   */
  response: Record<string, unknown> | null;
}
