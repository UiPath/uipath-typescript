import { BaseOptions, FolderScopedOptions, RequestOptions } from "../common/types";
import { PaginationOptions } from '../../utils/pagination';
import { JobState } from "../common/types";

export enum TaskUserType {
  /** A user of this type is supposed to be used by a human. */
  User = 'User',
  /** A user of this type is automatically created when adding a robot, is associated with Robot role and it is used by a robot when communicating with Orchestrator. */
  Robot = 'Robot',
  /** A user of type Directory User */
  DirectoryUser = 'DirectoryUser',
  /** A user of type Directory Group */
  DirectoryGroup = 'DirectoryGroup',
  /** A user of type Directory Robot Account */
  DirectoryRobot = 'DirectoryRobot',
  /** A user of type Directory External Application */
  DirectoryExternalApplication = 'DirectoryExternalApplication',
}

export interface UserLoginInfo {
  name: string;
  surname: string;
  userName: string;
  emailAddress: string;
  displayName: string;
  id: number;
  type: TaskUserType;
}

/**
 * Types of tasks available in Action Center.
 * Each type determines the task's behavior, UI rendering, and completion requirements.
 */
export enum TaskType {
  /** A form-based task that renders a UiPath form layout for user input */
  Form = 'FormTask',
  /** An externally managed task handled outside of Action Center */
  External = 'ExternalTask',
  /** A task powered by a UiPath App */
  App = 'AppTask',
  /** A document validation task for reviewing and correcting extracted document data */
  DocumentValidation = 'DocumentValidationTask',
  /** A document classification task for categorizing documents */
  DocumentClassification = 'DocumentClassificationTask',
  /** A data labeling task for annotating training data */
  DataLabeling = 'DataLabelingTask',
  /** A schema-first HITL task rendered in Action Center via a registered TaskSchema */
  QuickForm = 'QuickFormTask'
}

export enum TaskPriority {
  Low = 'Low',
  Medium = 'Medium',
  High = 'High',
  Critical = 'Critical'
}

export enum TaskStatus {
  Unassigned = 'Unassigned',
  Pending = 'Pending',
  Completed = 'Completed'
}

export enum TaskSlaCriteria {
  TaskCreated = 'TaskCreated',
  TaskAssigned = 'TaskAssigned',
  TaskCompleted = 'TaskCompleted'
}

export enum TaskSlaStatus {
  OverdueLater = 'OverdueLater',
  OverdueSoon = 'OverdueSoon',
  Overdue = 'Overdue',
  CompletedInTime = 'CompletedInTime'
}

export enum TaskSourceName {
  Agent = 'Agent',
  Workflow = 'Workflow',
  Maestro = 'Maestro',
  Default = 'Default'
}

export interface TaskSource {
  sourceName: TaskSourceName;
  sourceId: string;
  taskSourceMetadata: Record<string, unknown>;
}

/**
 * Task activity types
 */
export enum TaskActivityType {
  Created = 'Created',
  Assigned = 'Assigned',
  Reassigned = 'Reassigned',
  Unassigned = 'Unassigned',
  Saved = 'Saved',
  Forwarded = 'Forwarded',
  Completed = 'Completed',
  Commented = 'Commented',
  Deleted = 'Deleted',
  BulkSaved = 'BulkSaved',
  BulkCompleted = 'BulkCompleted',
  FirstOpened = 'FirstOpened'
}

/**
 * Tag information for tasks
 */
export interface Tag {
  name: string;
  displayName: string;
  displayValue: string;
}

/**
 * Task activity information
 */
export interface TaskActivity {
  task?: RawTaskGetResponse;
  organizationUnitId: number;
  taskId: number;
  taskKey: string;
  activityType: TaskActivityType;
  creatorUserId: number;
  targetUserId: number | null;
  createdTime: string;
}

export interface TaskSlaDetail {
  expiryTime?: string;
  startCriteria?: TaskSlaCriteria;
  endCriteria?: TaskSlaCriteria;
  status?: TaskSlaStatus;
}

export interface TaskAssignment {
  assignee?: UserLoginInfo;
  task?: RawTaskGetResponse;
  id?: number;
}

/**
 * Kind of instance a task is linked to.
 */
export enum TaskLinkInstanceType {
  Undefined = 'Undefined',
  Process = 'Process',
  /** A process instance, which may run under a case. */
  ProcessOrchestration = 'ProcessOrchestration',
  WebApp = 'WebApp',
  Agent = 'Agent',
  TestAutomationProcess = 'TestAutomationProcess',
  Api = 'Api',
  MCPServer = 'MCPServer',
  BusinessRules = 'BusinessRules',
  /** A case instance. */
  CaseManagement = 'CaseManagement',
  Flow = 'Flow',
  Function = 'Function',
}

/**
 * A Maestro instance a task belongs to. A task raised by a process that runs under a
 * case is linked to both the process instance and the case instance.
 */
export interface TaskLink {
  /** Id of the linked instance. */
  instanceId: string;
  /** Kind of the linked instance. */
  instanceType: TaskLinkInstanceType;
  /** Id of the case instance a linked process instance runs under, null when there is none. */
  hierarchyKey: string | null;
  /** Key of the linked instance's process, null when it is not known. */
  processKey: string | null;
}

/**
 * Base interface containing common fields shared across all task response types
 */
export interface TaskBaseResponse {
  status: TaskStatus;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  folderId: number;
  key: string;
  isDeleted: boolean;
  createdTime: string;
  id: number;
  action: string | null;
  externalTag: string | null;
  lastAssignedTime: string | null;
  completedTime: string | null;
  parentOperationId: string | null;
  deleterUserId: number | null;
  deletedTime: string | null;
  lastModifiedTime: string | null;
  /** Key of the schema a QuickForm task was created with; `null` for other task types. */
  taskSchemaKey?: string | null;
}

/**
 * Fields common to every task-creation shape.
 */
export interface TaskCreateBaseOptions {
  title: string;
  data?: Record<string, unknown>;
  priority?: TaskPriority;
  /**
   * Free-form labels shown on the task. Supported for all task types.
   */
  labels?: string[];
}

/**
 * Options for creating a task.
 *
 * `type` defaults to {@link TaskType.External} when omitted. For a schema-first
 * HITL task, set `type: TaskType.QuickForm` and provide `taskSchemaKey` and
 * `schema`: the schema is registered under `taskSchemaKey` on first use and
 * reused (not updated) on later calls with the same key (keys are unique per
 * tenant).
 */
export interface TaskCreateOptions extends TaskCreateBaseOptions {
  /** Task type. Defaults to {@link TaskType.External} when omitted. */
  type?: TaskType;
  /**
   * Schema key for a QuickForm task. Required when `type` is
   * {@link TaskType.QuickForm}; ignored for other task types.
   */
  taskSchemaKey?: string;
  /** Inline schema body for a QuickForm task, registered under `taskSchemaKey` on first use. */
  schema?: Record<string, unknown>;
  /** Enables actionable (e.g. Outlook) notifications for a QuickForm task. */
  isActionableMessageEnabled?: boolean;
  /** When omitted on a QuickForm task, the backend derives it from the referenced schema. */
  actionableMessageMetaData?: Record<string, unknown>;
  /** Identifies the job that triggered the schema creation (paired with `schema`). */
  creatorJobKey?: string;
}

export interface RawTaskCreateResponse extends TaskBaseResponse {
  waitJobState: JobState | null;
  assignedToUser: UserLoginInfo | null;
  taskSlaDetails: TaskSlaDetail[] | null;
  completedByUser: UserLoginInfo | null;
  taskAssignees: UserLoginInfo[] | null;
  processingTime: number | null;
  data: Record<string, unknown> | null;
}

export interface RawTaskGetResponse extends TaskBaseResponse {
  isCompleted: boolean;
  encrypted: boolean;
  bulkFormLayoutId: number | null;
  formLayoutId: number | null;
  taskSlaDetail: TaskSlaDetail | null;
  taskAssigneeName: string | null;
  lastModifierUserId: number | null;
  assignedToUser: UserLoginInfo | null;
  creatorUser?: UserLoginInfo;
  lastModifierUser?: UserLoginInfo;
  taskAssignments?: TaskAssignment[];
  activities?: TaskActivity[];
  /** Maestro instances the task belongs to. Returned when `taskLinks` is expanded. */
  taskLinks?: TaskLink[] | null;
  tags?: Tag[];

  //additional fields for form tasks
  formLayout?: Record<string, unknown>;
  actionLabel?: string | null;
  taskSlaDetails?: TaskSlaDetail[] | null;
  completedByUser?: UserLoginInfo | null;
  taskAssignmentCriteria?: TaskAssignmentCriteria;
  taskAssignees?: UserLoginInfo[] | null;
  taskSource?: TaskSource | null;
  processingTime?: number | null;
  data?: Record<string, unknown> | null;
}

/**
 * Defines how a task assignment is distributed.
 *
 * Defaults to {@link TaskAssignmentCriteria.SingleUser} (a direct single-user
 * assignment) when not specified. The group-based criteria tell Action Center
 * how to distribute the task across the members of a directory group.
 */
export enum TaskAssignmentCriteria {
  /** Assigned to a single user, like a direct assignment. */
  SingleUser = 'SingleUser',
  /** Assigned to the group member with the fewest pending tasks. */
  Workload = 'Workload',
  /** Assigned to all users in the group. */
  AllUsers = 'AllUsers',
  /** Assigned in a round-robin manner across the group's members. */
  RoundRobin = 'RoundRobin',
}

/**
 * Options for task assignment operations when called from a task instance
 * Requires either userId or userNameOrEmail, but not both. Optionally accepts
 * an assignment criteria; defaults to a single-user assignment, set a group
 * criteria (e.g. {@link TaskAssignmentCriteria.AllUsers}) for a directory group.
 */
export type TaskAssignOptions = (
  | { userId: number; userNameOrEmail?: never }
  | { userId?: never; userNameOrEmail: string }
) & {
  /**
   * How the assignment is distributed. Optional — defaults to
   * {@link TaskAssignmentCriteria.SingleUser} (a direct single-user assignment).
   * Set a group criteria (e.g. {@link TaskAssignmentCriteria.AllUsers}) to
   * distribute the task across a directory group's members.
   */
  assignmentCriteria?: TaskAssignmentCriteria;
};

/**
 * Options for task assignment operations when called from the service
 * Extends TaskAssignOptions with the required taskId field
 */
export type TaskAssignmentOptions = {
  taskId: number;
} & TaskAssignOptions;

export interface TasksUnassignOptions {
  taskIds: number[];
}

export interface TaskAssignmentResponse {
  taskId?: number;
  userId?: number;
  errorCode?: number;
  errorMessage?: string;
  userNameOrEmail?: string;
}

/**
 * Options for assigning a case task when called from a task instance.
 * Requires either userKey or userNameOrEmail, but not both.
 *
 * @internal
 */
export type TaskAssignForCaseAppOptions = (
  | {
      /** GUID of the user or group in the organization's directory, not the numeric id `assign` takes. */
      userKey: string;
      userNameOrEmail?: never;
    }
  | { userKey?: never; userNameOrEmail: string }
) & {
  /**
   * How the assignment is distributed. Defaults to {@link TaskAssignmentCriteria.SingleUser};
   * set a group criteria when `userKey` is a group's.
   */
  assignmentCriteria?: TaskAssignmentCriteria;
};

/**
 * Options for assigning a case task when called from the service.
 *
 * @internal
 */
export type TaskAssignmentForCaseAppOptions = { taskId: number } & TaskAssignForCaseAppOptions;

/**
 * A case task assignment that failed, with the reason.
 *
 * @internal
 */
export interface TaskAssignmentForCaseAppResponse {
  taskId: number;
  /** GUID of the requested assignee, null when they were not found. */
  userKey: string | null;
  /** Numeric id of the requested assignee, null when they were not found. */
  userId: number | null;
  errorCode: number;
  errorMessage: string | null;
  userNameOrEmail: string | null;
}

/**
 * Options for completing a task
 */
export type TaskCompleteOptions =
  | { type: TaskType.External; data?: any; action?: string }
  | { type: TaskType.DocumentValidation; data?: any; action?: string }
  | { type: TaskType.DocumentClassification; data?: any; action?: string }
  | { type: TaskType.DataLabeling; data?: any; action?: string }
  | { type: TaskType.Form; data: any; action: string }
  | { type: TaskType.App; data: any; action: string }
  | { type: TaskType.QuickForm; data: any; action: string }

/**
 * Options for completing a task when called from the service
 * Extends TaskCompleteOptions with the required taskId field
 */
export type TaskCompletionOptions = TaskCompleteOptions & { taskId: number }; 

/**
 * Options for getting tasks across folders
 */
export type TaskGetAllOptions = RequestOptions & PaginationOptions & {
  /**
   * Optional folder ID to filter tasks by folder
   */
  folderId?: number;
  /**
   * Optional flag to fetch tasks using admin permissions
   * When true, fetches tasks across folders
   * where the user has at least Task.View, Task.Edit and TaskAssignment.Create permissions
   * When false or omitted, fetches tasks across folders
   * where the user has at least Task.View and Task.Edit permissions
   */
  asTaskAdmin?: boolean;
}

/**
 * Options for getting tasks across cases
 *
 * @internal
 */
export type TaskGetAllForCaseAppOptions = RequestOptions & PaginationOptions & {
  /**
   * When true, gets the tasks of every assignee in the cases and folders the caller administers.
   * When false or omitted, gets the tasks the caller can work on.
   */
  asTaskAdmin?: boolean;
}

/**
 * Query options for getting a task by ID
 */
export interface TaskGetByIdOptions extends BaseOptions {
  /**
   * Optional task type. When not provided, method will automatically identify the 
   * task type and resolve accordingly, but it will be slower.
   * When provided, it will skip the step to identify the task type, so it will be faster.
   */
  taskType?: TaskType;
}

/**
 * Options for getting users with task permissions
 */
export type TaskGetUsersOptions = RequestOptions & PaginationOptions;

/**
 * Options for editing a task's metadata.
 */
export interface TaskEditMetadataOptions extends FolderScopedOptions {
  /** New title (max 512 characters). */
  title?: string;
  /** Task catalog to associate with the task. */
  taskCatalogId?: number;
  /** Set true to unassociate the task's catalog. */
  unlinkTaskCatalog?: boolean;
  /** New priority. */
  priority?: TaskPriority;
  /** Comment recorded with the edit (max 512 characters). */
  noteText?: string;
}

/**
 * Options for saving a task's data.
 */
export interface TaskSaveDataOptions extends FolderScopedOptions {
  /** Task type. Routes the save to the type-specific endpoint (Form and App tasks are saved via their own endpoints). Looked up automatically when omitted. */
  type?: TaskType;
}

/**
 * Raw task-data shape returned by `getData`, before any method attachment.
 */
export interface RawTaskDataGetResponse {
  id: number;
  key: string;
  title: string;
  type: TaskType;
  status: TaskStatus;
  priority: TaskPriority;
  folderId: number;
  data: Record<string, unknown> | null;
  action: string | null;
  createdTime: string;
  lastModifiedTime: string | null;
  /**
   * Key of the schema a QuickForm task was created with; `null` for other
   * task types. Pass it to `getSchemaByKey` to fetch the schema.
   */
  taskSchemaKey?: string | null;
  tags?: Tag[];
}

/**
 * A task schema (the QuickForm form definition), as returned by `getSchemaByKey`.
 */
export interface TaskSchemaGetResponse {
  /** Unique key the schema is registered under (a task's `taskSchemaKey`). */
  key: string;
  /** Human-readable schema name, if one was given. */
  name: string | null;
  /** The schema body (fields, outcomes, etc.). */
  schema: Record<string, unknown>;
  /** Key of the job that registered the schema, if any. */
  creatorJobKey: string | null;
  /** Key of the Maestro process the schema was registered from; `null` for debug runs. */
  processKey: string | null;
  /** Name of the process run by the job that registered the schema. Not returned for every tenant. */
  jobProcessName?: string | null;
  /** Id of the folder the schema was registered in. */
  folderId: number;
  /** Key of the folder the schema was registered in. Not returned for every tenant. */
  folderKey?: string;
  /** Creation timestamp. */
  createdTime: string;
}

/**
 * A field or an outcome in the schema of an App task.
 */
export interface TaskAppSchemaProperty {
  /** Unique identifier of the property. */
  key: string;
  /** Property name. The property's value is stored under this name in the task's `data`; for an outcome, this is the `action` to complete the task with. */
  name: string;
  /** Data type name, for example `String`, `Int64`, `Boolean`, `Decimal`, `DateOnly`, `Guid` or `Object`. */
  type: string;
  /** Namespace of the data type, for example `System`. */
  typeNamespace: string;
  /** Whether the value is a list of `type` items. */
  isList: boolean;
  /** Collection kind when `isList` is true, for example `Array`. Null for a single value. */
  collectionDataType: string | null;
  /** Name of the property's custom type, when it has one. Null for the built-in types. */
  customType: string | null;
  /** Whether a value is required to complete the task. */
  required: boolean;
  /** Version of the property within the schema. */
  version: number;
  /** Nested properties of an `Object` property. Empty for simple types. */
  properties: TaskAppSchemaProperty[];
}

/**
 * Schema of an App task, as defined by the action app the task was created for.
 */
export interface TaskAppSchema {
  /** Values passed to the task, shown read-only. */
  inputs: TaskAppSchemaProperty[];
  /** Values the user fills in. */
  outputs: TaskAppSchemaProperty[];
  /** Values passed to the task that the user can edit. */
  inOuts: TaskAppSchemaProperty[];
  /** Actions the task can be completed with. */
  outcomes: TaskAppSchemaProperty[];
}

/**
 * Schema of an App task, as returned by `getSchema`.
 */
export interface TaskAppSchemaGetResponse {
  /** Task type the schema belongs to. */
  type: TaskType.App;
  /** The schema of the task's action app. */
  schema: TaskAppSchema;
}

/**
 * Schema of a QuickForm task, as returned by `getSchema`: the schema the task
 * was created with, same as `getSchemaByKey` returns for the task's `taskSchemaKey`.
 */
export interface TaskQuickFormSchemaGetResponse extends TaskSchemaGetResponse {
  /** Task type the schema belongs to. */
  type: TaskType.QuickForm;
}

/**
 * A task's schema, as returned by `getSchema`. Check `type` to tell the two shapes apart.
 */
export type TaskGetSchemaResponse = TaskAppSchemaGetResponse | TaskQuickFormSchemaGetResponse;

/**
 * Raw task comment shape returned by the API, before any method attachment.
 */
export interface RawTaskCommentGetResponse {
  id: number;
  key: string;
  taskId: number;
  folderId: number;
  text: string;
  createdTime: string;
  creatorUserId: number;
  creatorUser?: UserLoginInfo;
  lastModifierUser?: UserLoginInfo;
}

/**
 * Options for listing a task's comments: folder scope (folderId/folderKey/folderPath) + filtering/sorting + pagination.
 */
export type TaskCommentGetByTaskIdOptions = RequestOptions & PaginationOptions & FolderScopedOptions;
