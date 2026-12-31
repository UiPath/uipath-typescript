export interface CollectionResponse<T> {
  value: T[];
}

/**
 * Standardized result interface for all operation methods (pause, cancel, complete, update, upload, etc.)
 * Success responses include data from the request context or API response
 */
export interface OperationResponse<TData> {
  /**
   * Whether the operation was successful
   */
  success: boolean;
  
  /**
   * Response data (can contain error details in case of failure)
   */
  data: TData;
}

/**
 * Common enum for job state used across services
 */
export enum JobState {
  Pending = 'Pending',
  Running = 'Running',
  Stopping = 'Stopping',
  Terminating = 'Terminating',
  Faulted = 'Faulted',
  Successful = 'Successful',
  Stopped = 'Stopped',
  Suspended = 'Suspended',
  Resumed = 'Resumed',
  Cancelled = 'Cancelled',
  /** Server-side fallback for an unrecognized or missing job state. */
  Unknown = 'Unknown'
}

/**
 * Lifecycle state of a connection.
 */
export enum ConnectionState {
  /** Connection is healthy and authorized. */
  Enabled = 'Enabled',
  /** Connection has been administratively disabled. */
  Disabled = 'Disabled',
  /** Token expired and needs re-authentication. */
  Expired = 'Expired',
  /** Connection failed validation or upstream error. */
  Failed = 'Failed',
}

/**
 * Enum for package types (Orchestrator process types)
 */
export enum PackageType {
  Undefined = 'Undefined',
  Process = 'Process',
  ProcessOrchestration = 'ProcessOrchestration',
  WebApp = 'WebApp',
  Agent = 'Agent',
  TestAutomationProcess = 'TestAutomationProcess',
  Api = 'Api',
  MCPServer = 'MCPServer',
  BusinessRules = 'BusinessRules',
  CaseManagement = 'CaseManagement',
  Flow = 'Flow',
  FlowAutomate = 'FlowAutomate',
  Function = 'Function',
}

export interface BaseOptions {
  expand?: string;
  select?: string;
}

/**
 * Common request options interface used across services for querying data
 */
export interface RequestOptions extends BaseOptions {
  filter?: string;
  orderby?: string;
}

/**
 * Selects a resource by exactly one identifier. Operational methods accept a
 * `ResourceRef` and resolve it internally to the canonical identifier the
 * API expects before executing the operation.
 *
 * Three variants — id (numeric), name (folder-scoped), or key (GUID). The
 * `?: never` markers reject supplying more than one at compile time.
 */
export type ResourceRef<TId> =
  | { id: TId; name?: never; key?: never }
  | { name: string; id?: never; key?: never }
  | { key: string; id?: never; name?: never };

/**
 * Folder-scoping fields only — the shared vocabulary for identifying an Orchestrator folder
 * without any OData query-shape options. Provide one of `folderId`, `folderKey`, or `folderPath`.
 * When more than one is supplied, all are forwarded; the server applies precedence
 * `folderPath` > `folderKey` > `folderId`.
 *
 * Use this as the base for **mutation** options (e.g. `updateValue`) where `expand`/`select`
 * carry no meaning. Read methods (`getByName`, `getById`) should extend `FolderScopedOptions`
 * instead so callers can shape the response via `$expand`/`$select`.
 */
export interface FolderScopingOnly {
  /** Numeric folder ID. */
  folderId?: number;
  /** Folder key (GUID-formatted string). */
  folderKey?: string;
  /** Slash-delimited folder path, e.g. `'Shared/Finance'`; `'.'` is the folder the code runs in. */
  folderPath?: string;
}

/**
 * Options that scope a name-based lookup (e.g. `getByName`) to a folder and let the caller
 * shape the OData response via `expand`/`select`. Adds the query-shape fields to
 * {@link FolderScopingOnly}.
 */
export interface FolderScopedOptions extends BaseOptions, FolderScopingOnly {}

/**
 * Debug context applied to API requests while the app runs inside a platform
 * debug session (for example, a coded action app opened from a debug task in
 * Action Center). While set, the processes the app starts and the functions it
 * invokes carry the parent job key, so the platform links the runs to that job
 * and, for a debug run, routes them as debug sub-jobs of that session.
 */
export interface DebugContext {
  /** Job key of the debug parent job, delivered to the app by its host (e.g. Action Center task context). */
  jobKey: string;
}
