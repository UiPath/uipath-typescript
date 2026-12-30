/**
 * Case App Types
 * Types for the Case App (v3) routes, authorized by Case persona grants.
 */

import { EscalationTriggerType } from './case-instances.types';
import { InstanceStatus } from './common.types';
import { ElementMetaData } from './instance-variables.types';
import { ProcessIncidentStatus, ProcessIncidentType, ProcessIncidentSeverity, DebugMode } from './incidents.types';

/**
 * SLA status of a case or stage, as the Case App routes report it.
 *
 * @experimental
 */
export enum CaseAppSlaStatus {
  /** Within the SLA deadline */
  OnTrack = 'OnTrack',
  /** Approaching the SLA deadline */
  AtRisk = 'AtRisk',
  /** Past the SLA deadline */
  Overdue = 'Overdue',
  /** The case or stage has completed */
  Completed = 'Completed',
  /** No SLA is defined, or its state cannot be determined */
  Unknown = 'Unknown',
}

/**
 * Coarse state of a case, as the Case App SLA summary reports it.
 *
 * @experimental
 */
export enum CaseAppState {
  /** Pending, running, retrying, resuming or upgrading */
  Open = 'Open',
  /** Paused or pausing */
  Paused = 'Paused',
  /** Cancelled or canceling */
  Cancelled = 'Cancelled',
  /** The completed instance status only */
  Completed = 'Completed',
  /** The faulted instance status only */
  Faulted = 'Faulted',
}

/**
 * Latest status and runtime SLA of one stage of a case instance.
 *
 * @experimental
 */
export interface CaseAppStage {
  /** Stage element id */
  elementId: string;
  name: string | null;
  /** Latest execution status of the stage (e.g. `InProgress`, `Completed`) */
  latestStatus: string;
  startedTime: string | null;
  /** When the stage finished, or `null` while it has not */
  completedTime: string | null;
  /** SLA deadline in UTC (ISO 8601), or `null` when no SLA is configured */
  slaDueTime: string | null;
  slaStatus: CaseAppSlaStatus | null;
  slaName: string | null;
  escalationRuleIndex: number | null;
  escalationRuleType: EscalationTriggerType | null;
  escalationRuleName: string | null;
}

/**
 * Per-stage status and SLA for a case instance.
 *
 * @experimental
 */
export interface CaseAppGetStagesResponse {
  caseInstanceId: string;
  stages: CaseAppStage[];
}

/**
 * Case-level SLA summary for a case instance.
 *
 * @experimental
 */
export interface CaseAppGetSlaSummaryResponse {
  caseInstanceId: string;
  folderKey: string | null;
  name: string | null;
  /** Human-readable case reference number */
  caseId: string | null;
  caseSummary: string | null;
  processKey: string | null;
  /** SLA deadline in UTC (ISO 8601) */
  slaDueTime: string | null;
  slaStatus: CaseAppSlaStatus | null;
  slaName: string | null;
  escalationRuleIndex: number | null;
  escalationRuleType: EscalationTriggerType | null;
  escalationRuleName: string | null;
  instanceStatus: InstanceStatus;
  /** Coarse case state, collapsing transitional instance statuses onto settled ones */
  state: CaseAppState;
  lastModifiedTime: string | null;
}

/**
 * An incident raised on a case instance.
 *
 * @experimental
 */
export interface CaseAppIncidentGetResponse {
  id: string;
  incidentId: string;
  instanceId: string;
  runId: string;
  organizationId: string;
  tenantId: string;
  folderKey: string;
  processKey: string | null;
  packageVersion: string | null;
  elementId: string | null;
  elementRunId: string | null;
  sourceElementId: string | null;
  incidentStatus: ProcessIncidentStatus;
  incidentType: ProcessIncidentType | null;
  incidentSeverity: ProcessIncidentSeverity | null;
  errorCode: string | null;
  errorMessage: string;
  errorDetails: string | null;
  errorTime: string;
  dependentFaultCode: string | null;
  comment: string | null;
  userUpdated: string | null;
  debugMode: DebugMode | null;
  incidentUpdateTime: string | null;
  traceId: string | null;
  aiSummary: string | null;
  aiRecommendations: string[] | null;
  processType: string | null;
}

/**
 * An ad-hoc task the caller can trigger.
 *
 * @experimental
 */
export interface CaseAppAdhocTask {
  /** Case plan name — the name `triggerAdhocTaskForCaseApp` takes */
  taskName: string;
  taskId: string | null;
}

/**
 * A stage and the ad-hoc tasks the caller can trigger in it.
 *
 * @experimental
 */
export interface CaseAppAdhocTaskStage {
  stageId: string | null;
  stageLabel: string;
  tasks: CaseAppAdhocTask[];
}

/**
 * Options for triggering an ad-hoc task.
 *
 * @experimental
 */
export interface CaseAppTriggerAdhocTaskOptions {
  /** Forwarded to the task verbatim; not validated against the task's declared inputs */
  taskInput?: Record<string, unknown>;
}

/**
 * Options for selecting the next stage.
 *
 * @experimental
 */
export interface CaseAppSelectStageOptions {
  /** Which waiting stage receives the selection; required when several stages are waiting at once */
  waitingStageId?: string;
}

/**
 * State of a stage in the case status.
 *
 * @internal
 */
export enum CaseAppStageState {
  Entered = 'entered',
  /** The stage finished its work */
  Completed = 'completed',
  /** The stage was left before it finished */
  Exited = 'exited',
}

/**
 * State of a task in the case status.
 *
 * @internal
 */
export enum CaseAppTaskState {
  Running = 'running',
  Completed = 'completed',
  /** The task ended without completing; `reason` says why */
  Exited = 'exited',
}

/**
 * Why a task exited without completing.
 *
 * @internal
 */
export enum CaseAppTaskExitReason {
  Failed = 'failed',
  /** A user ended the task */
  UserExited = 'userExited',
  Cancelled = 'cancelled',
}

/**
 * Category of a task error.
 *
 * @internal
 */
export enum CaseAppTaskErrorCategory {
  User = 'User',
  System = 'System',
  Deployment = 'Deployment',
}

/**
 * What a milestone belongs to.
 *
 * @internal
 */
export enum CaseAppMilestoneType {
  Case = 'case',
  Stage = 'stage',
}

/**
 * A stage the case has entered.
 *
 * @internal
 */
export interface CaseAppStageStatus {
  name: string;
  status: CaseAppStageState;
  /** When the stage last changed, in UTC (ISO 8601). Absent when not recorded. */
  lastUpdatedTime?: string;
}

/**
 * Error of a failed task.
 *
 * @internal
 */
export interface CaseAppTaskError {
  code?: string;
  category?: CaseAppTaskErrorCategory;
  /** HTTP status of the failure, when there was one */
  status?: number;
}

/**
 * One run of a case task.
 *
 * @internal
 */
export interface CaseAppTaskStatus {
  /** Identifies this run of the task */
  identifier: string;
  name: string;
  status: CaseAppTaskState;
  /** When the task last changed, in UTC (ISO 8601). Absent when not recorded. */
  lastUpdatedTime?: string;
  /** Present on an exited task */
  reason?: CaseAppTaskExitReason;
  /** Present on a failed task when the error is known */
  error?: CaseAppTaskError;
}

/**
 * A milestone the case has reached.
 *
 * @internal
 */
export interface CaseAppMilestoneStatus {
  name: string;
  type: CaseAppMilestoneType;
  /** Name of the stage the milestone belongs to. Absent on a case milestone. */
  stage?: string;
  /** When the milestone was reached, in UTC (ISO 8601). Absent when not recorded. */
  lastUpdatedTime?: string;
}

/**
 * What has happened in a case instance so far.
 *
 * @internal
 */
export interface CaseAppGetStatusResponse {
  stages: CaseAppStageStatus[];
  tasks: CaseAppTaskStatus[];
  milestones: CaseAppMilestoneStatus[];
}

/**
 * A case variable with its current value.
 *
 * @internal
 */
export interface CaseAppVariable {
  id: string;
  /** Name given in the case design, or the id when it has none */
  name: string;
  /** Type name such as "string" or "integer", or "any" when it is not known */
  type: string;
  value: unknown;
}

/**
 * Variables of a case instance.
 *
 * @internal
 */
export interface CaseAppGetVariablesResponse {
  instanceId: string;
  parentElementId: string | null;
  globalVariables: CaseAppVariable[];
  elements: ElementMetaData[];
}

/**
 * Options for getting the variables of a case instance.
 *
 * @internal
 */
export interface CaseAppGetVariablesOptions {
  /** Scope the variables to one parent element, such as a stage. Root-level variables are returned when omitted. */
  parentElementId?: string;
}
