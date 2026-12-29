/**
 * Case Instance Types
 * Types and interfaces for Maestro case instance management
 */

import { PaginationOptions } from "../../utils/pagination";
import { InstanceGetVariablesOptions, InstanceGetVariablesResponse } from "./instance-variables.types";
import { InstanceStatus } from "./common.types";

/**
 * Options for the Case Instances service constructor.
 *
 * @experimental
 */
export interface CaseInstancesOptions {
  /**
   * Route requests through the Case App routes, which authorize with Case persona grants instead
   * of folder permissions. Requires a user token for a user holding Case persona grants on the
   * processes involved; PAT and client-credentials tokens are rejected. `pause`, `resume` and
   * `getVariables` have no equivalent Case App route and throw while this is on.
   * Defaults to `false`.
   */
  useCaseAppRoutes?: boolean;
}

/**
 * Response for getting a single case instance
 */
export interface RawCaseInstanceGetResponse {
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
  completedTime: string;
  instanceRuns: CaseInstanceRun[];
  /** Human-readable case reference number */
  caseId?: string | null;
  organizationId?: string;
  tenantId?: string;
  createdTime?: string | null;
  /** Absent when the case has no priority */
  priority?: CasePriority;
  /** Why the case has its current priority. Absent when none was given. */
  priorityReason?: string;
  // Properties from case JSON
  caseAppConfig?: CaseAppConfig;
  caseType?: string;
  caseTitle?: string;
}

/**
 * Priority of a case instance. Higher values are more urgent.
 */
export enum CasePriority {
  Low = 25,
  Medium = 45,
  High = 65,
  Critical = 95,
}

/**
 * Options for updating the priority of a case instance.
 */
export interface CaseInstanceUpdatePriorityOptions {
  /** Why the priority changes (up to 1000 characters). Ignored when the priority stays the same. */
  reason?: string;
}

/**
 * Response for updating the priority of a case instance.
 */
export interface CaseInstanceUpdatePriorityResponse {
  instanceId: string;
  /** Priority the case has now */
  priority: CasePriority;
  /** Priority before the update, or `null` when the case had none */
  previousPriority: CasePriority | null;
  /** `false` when the case already had this priority */
  changed: boolean;
}

/**
 * Case instance run information
 */
export interface CaseInstanceRun {
  runId: string;
  status: string;
  startedTime: string;
  completedTime: string;
}

/**
 * Query options for getting case instances
 */
export interface CaseInstanceGetAllOptions {
  packageId?: string;
  /** Requires `packageId` */
  packageVersion?: string;
  processKey?: string;
  /** Incident error code */
  errorCode?: string;
  /** Folder to list from. Required with Case App routes, which list one folder; ignored otherwise. */
  folderKey?: string;
  /** Instance statuses to include */
  statuses?: InstanceStatus[];
  /** Human-readable case reference number */
  caseId?: string;
  creatorUserKey?: string;
  /** Lower bound of the started-time range */
  startedTimeStart?: Date;
  /** Upper bound of the started-time range */
  startedTimeEnd?: Date;
  sortBy?: CaseInstanceSortBy;
  /** Defaults to descending */
  order?: CaseInstanceSortOrder;
}

/**
 * Field to sort case instances by.
 */
export enum CaseInstanceSortBy {
  StartedTime = 'startedTimeUtc',
  CompletedTime = 'completedTimeUtc',
  CreatedTime = 'createdTimeUtc',
  Status = 'status',
}

/**
 * Sort direction for case instances.
 */
export enum CaseInstanceSortOrder {
  Asc = 'Asc',
  Desc = 'Desc',
}

/**
 * Query options for getting case instances with pagination support
 */
export type CaseInstanceGetAllWithPaginationOptions = CaseInstanceGetAllOptions & PaginationOptions;

/**
 * Request for case instance operations (close, pause, resume)
 */
export interface CaseInstanceOperationOptions {
  comment?: string;
}

/**
 * Response for case instance operations (close, pause, resume)
 */
export interface CaseInstanceOperationResponse {
  instanceId: string;
  status: string;
  /** Whether the case reached a terminal state. Returned by `close` with Case App routes. */
  isCompleted?: boolean;
}

/**
 * Options for reopening a case instance.
 */
export interface CaseInstanceReopenOptions extends CaseInstanceOperationOptions {
  /**
   * The stage ID from which the case instance should be reopened. Cannot be combined with `event`.
   * When both are omitted, the case reopens with its state unchanged and waits for its next event.
   * Cases published before the current case model require it.
   */
  stageId?: string;
  /**
   * Event delivered to the case once it is reopened. Cannot be combined with `stageId`, and is
   * rejected for cases published before the current case model.
   */
  event?: CaseInstanceReopenEvent;
}

/**
 * Types of event a reopened case instance can receive.
 */
export enum CaseInstanceReopenEventType {
  /** Enters the stages named in `parameters.stageNames` without evaluating their entry rules */
  StageEntered = 'StageEntered',
}

/**
 * Event delivered to a case instance once it is reopened.
 */
export interface CaseInstanceReopenEvent {
  type: CaseInstanceReopenEventType;
  parameters: {
    /** Names of the stages to enter; at least one */
    stageNames: string[];
  };
  /** Identifier the case keeps for the event and the tasks it starts. Generated when omitted. */
  eventIdentifier?: string;
}

/**
 * Well-known message names understood by running case instances.
 */
export enum CaseInstanceMessageName {
  /** Selects the next stage when the case instance is waiting for a user to choose one */
  UserSelectStage = 'UserSelectStage',
  /** Starts a manually-triggered (ad-hoc) case task */
  UserAdhocTrigger = 'UserAdhocTrigger'
}

/**
 * Options for sending a message to a case instance.
 */
export interface CaseInstanceSendMessageOptions {
  /**
   * Data payload delivered with the message — e.g. `{ stageName: 'Review' }` for
   * `UserSelectStage`, or `{ taskNames: ['Approve Invoice'] }` for `UserAdhocTrigger`.
   */
  itemData?: Record<string, string | string[]>;
  /**
   * Message reference identifying the target wait point. Defaults to the case
   * instance itself, which is correct for most messages.
   */
  reference?: string;
}

/**
 * Case App Configuration Overview
 */
export interface CaseAppOverview {
  title: string;
  details: string;
}

/**
 * Case App Configuration from case JSON
 */
export interface CaseAppConfig {
  caseSummary?: string;
  overview?: CaseAppOverview[];
}

/**
 * SLA status for a case instance
 */
export enum SlaSummaryStatus {
  /** Case is within SLA deadline */
  ON_TRACK = 'On Track',
  /** Case is approaching SLA deadline based on at-risk percentage threshold */
  AT_RISK = 'At Risk',
  /** Case has exceeded SLA deadline */
  OVERDUE = 'Overdue',
  /** Case instance has completed */
  COMPLETED = 'Completed',
  /** SLA status cannot be determined (no SLA deadline defined) */
  UNKNOWN = 'Unknown'
}

/**
 * SLA summary response for a single case instance
 */
export interface SlaSummaryResponse {
  /** Unique identifier of the case instance */
  caseInstanceId: string;
  /** Folder key that the case instance belongs to */
  folderKey: string;
  /** Display name of the SLA rule */
  name: string;
  /** Human-readable reference number for a case instance */
  externalId: string;
  /** Summary text for the case instance — may be empty */
  caseSummary: string;
  /** Unique key of the process associated with the case instance */
  processKey: string;
  /** SLA deadline timestamp in UTC (ISO 8601 format) */
  slaDueTime: string;
  /** Current SLA status indicating whether the deadline is met, at risk, or breached */
  slaStatus: SlaSummaryStatus;
  /** Index of the escalation rule currently applied to the SLA */
  escalationRuleIndex: string;
  escalationRuleType: EscalationTriggerType;
  /** Current status of the case instance */
  instanceStatus: InstanceStatus;
  /** Last modification timestamp in UTC (ISO 8601 format) */
  lastModifiedTime: string;
}

/**
 * Options for querying SLA summary
 */
export type CaseInstanceSlaSummaryOptions = PaginationOptions & {
  /** Filter to a specific case instance */
  caseInstanceId?: string;
  /** Filter by event start time in UTC */
  startTimeUtc?: Date;
  /** Filter by event end time in UTC */
  endTimeUtc?: Date;
};

/**
 * Stage SLA summary for a single stage within a case instance (from Insights RTM)
 */
export interface CaseInstanceStageSLAStage {
  /** Stage element identifier */
  elementId: string;
  /** Stage display name */
  name: string;
  /** Current execution status of the stage */
  latestStatus: string;
  /** SLA deadline timestamp in UTC (e.g. `"9/17/2025 8:35:38 PM"`) or empty string if no SLA is configured */
  slaDueTime: string;
  /** SLA status for this stage */
  slaStatus: SlaSummaryStatus;
  /** Index of the current escalation rule */
  escalationRuleIndex: string;
  /** Type of the current escalation rule */
  escalationRuleType: EscalationTriggerType;
}

/**
 * Stages SLA summary for a single case instance (from Insights RTM)
 */
export interface CaseInstanceStageSLAResponse {
  /** Case instance identifier */
  caseInstanceId: string;
  /** Stages within this case instance */
  stages: CaseInstanceStageSLAStage[];
}

/**
 * Options for querying stages SLA summary
 */
export interface CaseInstanceStageSLAOptions {
  /** Filter to a specific case instance */
  caseInstanceId?: string;
}

/**
 * Case stage task type
 */
export enum StageTaskType {
  EXTERNAL_AGENT = 'external-agent',
  RPA = 'rpa',
  AGENTIC_PROCESS = 'process',
  AGENT = 'agent',
  ACTION = 'action',
  API_WORKFLOW = 'api-workflow'
}

/**
 * Stage task information
 */
export interface StageTask {
  id: string;
  name: string;
  completedTime: string;
  startedTime: string;
  status: string;
  type: StageTaskType;
}

/**
 * Escalation recipient scope
 */
export enum EscalationRecipientScope {
  USER = 'user',
  USER_GROUP = 'usergroup'
}

/**
 * Escalation rule recipient information
 */
export interface EscalationRecipient {
  /** Type of recipient (user or usergroup) */
  scope: EscalationRecipientScope;
  /** Identifier for a user/usergroup */
  target: string;
  /** The email id of the user/usergroup */
  value: string;
}

/**
 * Escalation action type
 */
export enum EscalationActionType {
  NOTIFICATION = 'notification'
}

/**
 * Escalation rule action configuration
 */
export interface EscalationAction {
  type: EscalationActionType;
  recipients: EscalationRecipient[];
}

/**
 * Escalation rule trigger type
 */
export enum EscalationTriggerType {
  SLA_BREACHED = 'sla-breached',
  AT_RISK = 'at-risk',
  /** Default value when no escalation rule is defined */
  NONE = 'None'
}

/**
 * Escalation rule trigger metadata
 */
export interface EscalationTriggerMetadata {
  type?: EscalationTriggerType;
  atRiskPercentage?: number;
}

/**
 * Escalation rule configuration
 */
export interface EscalationRule {
  /** Escalation rule identifier */
  id?: string;
  /** Escalation rule display name */
  displayName?: string;
  triggerInfo: EscalationTriggerMetadata;
  action?: EscalationAction;
}

/**
 * SLA duration unit
 */
export enum SLADurationUnit {
  MINUTES = 'min',
  HOURS = 'h',
  DAYS = 'd',
  WEEKS = 'w',
  MONTHS = 'm'
}

/**
 * SLA configuration for stages
 */
export interface StageSLA {
  length?: number;
  duration?: SLADurationUnit;
  escalationRule?: EscalationRule[];
}

/**
 * A single SLA rule configured on a stage. A stage can carry several rules; the one whose
 * `expression` is `=js:true` is the default (unconditional) rule.
 */
export interface StageSLARule extends StageSLA {
  /** SLA rule identifier */
  id?: string;
  /** SLA rule display name (e.g. `'Default SLA'`) */
  displayName?: string;
  /** Condition under which the rule applies; `=js:true` for the default rule */
  expression: string;
}

/**
 * Stage information from case instances
 */
export interface CaseGetStageResponse {
  id: string;
  name: string;
  /** Default (unconditional) SLA of the stage, undefined when the stage has no default SLA rule */
  sla?: StageSLA;
  /** All SLA rules configured on the stage, including conditional ones */
  slaRules?: StageSLARule[];
  status: string;
  tasks: StageTask[][];
}

/**
 * Case element execution metadata
 */
export interface ElementExecutionMetadata {
  completedTime: string | null;
  elementId: string;
  elementName: string;
  parentElementId: string | null;
  startedTime: string;
  /** Element status (e.g., "Completed", "Faulted", "Running") */
  status: string;
  processKey: string;
  /** External reference link, eg link to the HITL task in Action Center */
  externalLink: string;
  /** List of element runs for the element */
  elementRuns: ElementRunMetadata[];
  /** BPMN element type */
  elementType?: string;
  /** What the element does — an action, an agent, an automation */
  elementExtensionType?: string | null;
  runId?: string;
  parentRunId?: string | null;
  parentElementRunId?: string | null;
  caseInstanceId?: string | null;
  /** The stage the element belongs to */
  caseStageElementId?: string | null;
  jobKey?: string | null;
  maestroLink?: string | null;
}

/**
 * Response for getting case instance element executions
 */
export interface CaseInstanceExecutionHistoryResponse {
  creationUserKey: string | null;
  folderKey: string;
  instanceDisplayName: string;
  instanceId: string;
  packageId: string;
  packageKey: string;
  packageVersion: string;
  processKey: string;
  source: string;
  /** Element status (e.g., "Completed", "Faulted", "Running", "Pausing", "Canceling") */
  status: string;
  startedTime: string;
  completedTime: string | null;
  elementExecutions: ElementExecutionMetadata[];
  /** Human-readable case reference number */
  caseId?: string | null;
  organizationId?: string;
  tenantId?: string;
  traceId?: string | null;
  caseSummary?: string | null;
  caseSummaryExpression?: string | null;
  /** Details cards configured on the case app */
  sections?: CaseInstanceSection[] | null;
  sectionsExpressions?: CaseInstanceSection[] | null;
}

/**
 * A details card configured on the case app.
 */
export interface CaseInstanceSection {
  id: string | null;
  title: string | null;
  /** Fields configured by the case app author, returned as the API sends them */
  details: Record<string, unknown> | null;
}

/**
 * Element types the execution history can be filtered by.
 */
export enum CaseInstanceElementType {
  /** Human-in-the-loop (Action Center) tasks */
  Hitl = 'hitl',
  /** AI agents */
  Agent = 'agent',
  /** Robotic Process Automation (RPA) processes */
  Rpa = 'rpa',
  /** API workflows */
  ApiWorkflow = 'apiworkflow',
}

/**
 * Options for getting a case instance's execution history.
 */
export interface CaseInstanceGetExecutionHistoryOptions {
  /** Only return elements of these types */
  elementTypes?: CaseInstanceElementType[];
}

/**
 * Element run metadata
 */
export interface ElementRunMetadata {
  status: string;
  startedTime: string;
  completedTime: string | null;
  elementRunId: string;
  parentElementRunId: string | null;
  incomingFlowId?: string | null;
  incomingFlowIds?: string[];
  markerItemIndex?: number | null;
  workflowId?: string | null;
  version?: number | null;
  jobKey?: string | null;
  /** External reference, e.g. the Action Center task */
  externalLink?: string | null;
  maestroLink?: string | null;
}

/**
 * Response for getting global variables for case instance
 */
export interface CaseInstanceGetVariablesResponse extends InstanceGetVariablesResponse {}

/**
 * Options for getting global variables
 */
export interface CaseInstanceGetVariablesOptions extends InstanceGetVariablesOptions {}
