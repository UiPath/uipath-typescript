import { JobState, RequestOptions, BaseOptions, FolderScopedOptions, PackageType } from '../common/types';
import { PaginationOptions } from '../../utils/pagination';

export { PackageType };

/**
 * Enum for job priority
 */
export enum JobPriority {
  Low = 'Low',
  Normal = 'Normal',
  High = 'High'
}

/**
 * Enum for target framework
 */
export enum TargetFramework {
  Legacy = 'Legacy',
  Windows = 'Windows',
  Portable = 'Portable'
}

/**
 * Enum for robot size
 */
export enum RobotSize {
  Small = 'Small',
  Standard = 'Standard',
  Medium = 'Medium',
  Large = 'Large'
}

/**
 * Enum for remote control access
 */
export enum RemoteControlAccess {
  None = 'None',
  ReadOnly = 'ReadOnly',
  Full = 'Full'
}

/**
 * Enum for process start strategy
 */
export enum StartStrategy {
  All = 'All',
  Specific = 'Specific',
  RobotCount = 'RobotCount',
  JobsCount = 'JobsCount',
  ModernJobsCount = 'ModernJobsCount'
}

/**
 * Enum for package source type
 */
export enum PackageSourceType {
  Manual = 'Manual',
  Schedule = 'Schedule',
  Queue = 'Queue',
  StudioWeb = 'StudioWeb',
  IntegrationTrigger = 'IntegrationTrigger',
  StudioDesktop = 'StudioDesktop',
  AutomationOpsPipelines = 'AutomationOpsPipelines',
  Apps = 'Apps',
  SAP = 'SAP',
  HttpTrigger = 'HttpTrigger',
  HttpTriggerWithCallback = 'HttpTriggerWithCallback',
  RobotAPI = 'RobotAPI',
  Assistant = 'Assistant',
  CommandLine = 'CommandLine',
  RobotNetAPI = 'RobotNetAPI',
  Autopilot = 'Autopilot',
  TestManager = 'TestManager',
  AgentService = 'AgentService',
  ProcessOrchestration = 'ProcessOrchestration',
  PluginEcosystem = 'PluginEcosystem',
  PerformanceTesting = 'PerformanceTesting',
  AgentHub = 'AgentHub',
  ApiWorkflow = 'ApiWorkflow'
}

/**
 * Enum for job source type
 */
export enum JobSourceType {
  Manual = 'Manual',
  Schedule = 'Schedule',
  Agent = 'Agent',
  Queue = 'Queue',
  StudioWeb = 'StudioWeb',
  IntegrationTrigger = 'IntegrationTrigger',
  StudioDesktop = 'StudioDesktop',
  AutomationOpsPipelines = 'AutomationOpsPipelines',
  Apps = 'Apps',
  SAP = 'SAP',
  HttpTrigger = 'HttpTrigger',
  HttpTriggerCallback = 'HttpTriggerCallback',
  RobotAPI = 'RobotAPI',
  CommandLine = 'CommandLine',
  RobotNetAPI = 'RobotNetAPI',
  Autopilot = 'Autopilot',
  TestManager = 'TestManager',
  AgentService = 'AgentService',
  ProcessOrchestration = 'ProcessOrchestration',
  PluginEcosystem = 'PluginEcosystem',
  PerformanceTesting = 'PerformanceTesting',
  AgentHub = 'AgentHub',
  ApiWorkflow = 'ApiWorkflow',
  CaseManagement = 'CaseManagement',
}

/**
 * Enum for stop strategy
 */
export enum StopStrategy {
  SoftStop = 'SoftStop',
  Kill = 'Kill'
}

/**
 * Enum for runtime type
 */
export enum RuntimeType {
  NonProduction = 'NonProduction',
  Attended = 'Attended',
  Unattended = 'Unattended',
  Development = 'Development',
  Studio = 'Studio',
  RpaDeveloper = 'RpaDeveloper',
  StudioX = 'StudioX',
  CitizenDeveloper = 'CitizenDeveloper',
  Headless = 'Headless',
  StudioPro = 'StudioPro',
  RpaDeveloperPro = 'RpaDeveloperPro',
  TestAutomation = 'TestAutomation',
  AutomationCloud = 'AutomationCloud',
  Serverless = 'Serverless',
  AutomationKit = 'AutomationKit',
  ServerlessTestAutomation = 'ServerlessTestAutomation',
  AutomationCloudTestAutomation = 'AutomationCloudTestAutomation',
  AttendedStudioWeb = 'AttendedStudioWeb',
  Hosting = 'Hosting',
  AssistantWeb = 'AssistantWeb',
  ProcessOrchestration = 'ProcessOrchestration',
  AgentService = 'AgentService',
  AppTest = 'AppTest',
  PerformanceTest = 'PerformanceTest',
  BusinessRule = 'BusinessRule',
  CaseManagement = 'CaseManagement',
  Flow = 'Flow',
  Local = 'Local',
}


/**
 * Interface for Job Attachment
 */
export interface JobAttachment {
  attachmentId: string;
  jobKey?: string;
  category?: string;
  attachmentName?: string;
}

/**
 * Interface for common process properties shared across multiple interfaces
 */
export interface ProcessProperties {
  jobPriority?: JobPriority | null;
  specificPriorityValue?: number | null;
  inputArguments?: string| null;
  environmentVariables?: string | null;
  entryPointPath?: string | null;
  remoteControlAccess?: RemoteControlAccess | null;
  requiresUserInteraction?: boolean | null;
}

/**
 * Interface for common folder properties
 */
export interface FolderProperties {
  folderId: number;
  folderName: string | null;
}

/**
 * Base interface for process start request
 */
export interface BaseProcessStartRequest extends ProcessProperties {
  strategy?: StartStrategy;
  robotIds?: number[];
  machineSessionIds?: number[];
  noOfRobots?: number;
  jobsCount?: number;
  source?: PackageSourceType;
  runtimeType?: RuntimeType;
  inputFile?: string;
  reference?: string;
  attachments?: JobAttachment[];
  targetFramework?: TargetFramework;
  resumeOnSameContext?: boolean;
  batchExecutionKey?: string;
  stopProcessExpression?: string;
  stopStrategy?: StopStrategy;
  killProcessExpression?: string;
  alertPendingExpression?: string;
  alertRunningExpression?: string;
  runAsMe?: boolean;
  parentOperationId?: string;
}

/**
 * Interface for start process request with processKey
 */
export interface ProcessStartRequestWithKey extends BaseProcessStartRequest {
  processKey: string;
  processName?: string;
}

/**
 * Interface for start process request with processName
 */
export interface ProcessStartRequestWithName extends BaseProcessStartRequest {
  processKey?: string;
  processName: string;
}

/**
 * Interface for start process request
 * Either processKey or processName must be provided
 */
export type ProcessStartRequest = ProcessStartRequestWithKey | ProcessStartRequestWithName;

/**
 * Selects a process by exactly one identifier. Used by `ProcessServiceModel.start`.
 *
 * - `{ name }` — process name. Requires a folder scope (`folderId` / `folderKey` /
 *   `folderPath`) to disambiguate across folders.
 * - `{ key }` — process GUID. A folder scope is still required so the job routes
 *   to the right folder.
 *
 * `{ id }` is intentionally not supported. Every {@link ProcessGetResponse}
 * already exposes `key` alongside `id`, so any caller that has the id has the
 * key too — pass `{ key: process.key }` directly.
 */
export type ProcessRef =
  | { name: string; key?: never }
  | { key: string; name?: never };

/**
 * Options for the ref-based `start(processRef, options?)` signature. Combines folder
 * scoping (`folderId` / `folderKey` / `folderPath`), response-shape controls
 * (`expand`, `select`, `filter`, `orderby`) and every `BaseProcessStartRequest`
 * startInfo field. Identity fields (`processKey` / `processName`) do not appear
 * here — they come from the `ProcessRef` argument.
 */
export interface ProcessStartRefOptions extends ProcessStartOptions, BaseProcessStartRequest {}

/**
 * Interface for robot metadata
 */
export interface RobotMetadata {
  id: number;
  name?: string;
  username?: string;
}

/**
 * Interface for machine
 */
export interface Machine {
  id: number;
  name?: string;
}

/**
 * Interface for job error
 */
export interface JobError {
  code?: string;
  title?: string;
  detail?: string;
  category?: string;
  status?: number;
  timestamp?: string;
}

/**
 * Enum for job type
 */
export enum JobType {
  Unattended = 'Unattended',
  Attended = 'Attended',
  ServerlessGeneric = 'ServerlessGeneric'
}

/**
 * Interface for argument metadata
 */
export interface ArgumentMetadata {
  input?: string;
  output?: string;
}

/**
 * Interface for job response
 */
export interface ProcessStartResponse extends ProcessProperties, FolderProperties {
  key: string;
  startTime: string | null;
  endTime: string | null;
  state: JobState;
  source: string;
  sourceType: JobSourceType;
  batchExecutionKey: string;
  info: string | null;
  createdTime: string;
  startingScheduleId: number | null;
  processName: string;
  /** Key of the process this job was started from. */
  processKey: string;
  type: JobType;
  inputFile: string | null;
  outputArguments: string | null;
  outputFile: string | null;
  hostMachineName: string | null;
  persistenceId: string | null;
  resumeVersion: number | null;
  stopStrategy: StopStrategy | null;
  runtimeType: RuntimeType;
  processVersionId: number | null;
  reference: string;
  packageType: PackageType;
  machine?: Machine;
  resumeOnSameContext: boolean;
  localSystemAccount: string;
  orchestratorUserIdentity: string | null;
  startingTriggerId: string | null;
  maxExpectedRunningTimeSeconds: number | null;
  parentJobKey: string | null;
  resumeTime: string | null;
  lastModifiedTime: string | null;  
  jobError: JobError | null;
  errorCode: string | null;
  robot?: RobotMetadata;
  id: number;
}

/**
 * Interface for process response
 */
export interface ProcessGetResponse extends ProcessProperties, FolderProperties {
  key: string;
  packageKey: string;
  packageVersion: string;
  isLatestVersion: boolean;
  isPackageDeleted: boolean;
  description: string;
  name: string;
  entryPointId: number;
  packageType: PackageType;
  supportsMultipleEntryPoints: boolean;
  isConversational: boolean | null;
  minRequiredRobotVersion: string | null;
  isCompiled: boolean;
  arguments: ArgumentMetadata;
  autoUpdate: boolean;
  hiddenForAttendedUser: boolean;
  feedId: string;
  folderKey: string;
  targetFramework: TargetFramework;
  robotSize: RobotSize | null;
  lastModifiedTime: string | null;  
  lastModifierUserId: number | null;
  createdTime: string;              
  creatorUserId: number;
  id: number;
}

/**
 * Options for getting processes across folders
 */
export type ProcessGetAllOptions = RequestOptions & PaginationOptions & {
  /**
   * Optional folder ID to filter processes by folder
   */
  folderId?: number;
}

/**
 * Options for getting a single process by ID
 */
export interface ProcessGetByIdOptions extends BaseOptions {}

/**
 * Options for getting a single process by name
 */
export interface ProcessGetByNameOptions extends FolderScopedOptions {}

/**
 * Options for getting the entry points of a process package
 */
export interface ProcessGetEntryPointsOptions {
  /** Feed that holds the package (a process's `feedId`). The tenant feed is searched when omitted */
  feedId?: string;
}

/**
 * A place a process package can be started from, with the arguments it takes there
 */
export interface ProcessEntryPointGetResponse {
  /** GUID of the entry point */
  uniqueId: string;
  /** Path inside the package. Pass it as `entryPointPath` when starting the process */
  path: string | null;
  /** Name shown to users, null when none is set */
  displayName: string | null;
  /** Kind of process the entry point starts, null when the package does not say */
  type: PackageType | null;
  /** JSON text describing the input arguments, null when there are none */
  inputArguments: string | null;
  /** JSON text describing the output arguments, null when there are none */
  outputArguments: string | null;
}

/**
 * Options for starting a process. Combines folder scoping
 * (`folderId` / `folderKey` / `folderPath`) with the OData query options
 * (`expand`, `select`, `filter`, `orderby`) accepted by the start endpoint.
 *
 * Folder scoping is optional in the type — the SDK falls back to the
 * init-time folderKey (a coded function's `ctx.platform.folderKey`, or
 * `<meta name="uipath:folder-key">` in coded-app deployments). A
 * `ValidationError` is raised when neither is provided.
 */
export interface ProcessStartOptions extends FolderScopedOptions, RequestOptions {}

