/** Severity level for toast messages displayed in Action Center. */
export enum MessageSeverity {
  Info = 'info',
  Error = 'error',
  Success = 'success',
  Warning = 'warning',
}

/** Represents the status of a task in Action Center. */
export enum TaskStatus {
  Unassigned = 'Unassigned',
  Pending = 'Pending',
  Completed = 'Completed'
}

/** Details of task opened in Action Center. */
export type Task = {
  /** Unique identifier of the task. */
  taskId: number;
  /** Display title of the task. */
  title: string;
  /** Current status of the task. */
  status: TaskStatus;
  /** Whether the task is in read-only mode for the current user. Disable editing if this is true */
  isReadOnly: boolean;
  /** The action that was taken to complete the task, or `null` if not yet completed. */
  action: string | null;
  /** Data of the task. */
  data: unknown;
  /** ID of the folder the task belongs to. */
  folderId: number;
  /** Display name of the folder the task belongs to. */
  folderName: string;
  /** GUID key of the job that created the task, or `null` if the task was not created by a job. */
  jobKey: string | null;
  /** UI theme that Action Center is currently using. */
  theme: Theme;
};

/** UI theme applied to Action Center, passed to the coded action app on load. */
export enum Theme {
  AutoTheme = 'autoTheme',
  Light = 'light',
  Dark = 'dark',
  LightHighContrast = 'light-hc',
  DarkHighContrast = 'dark-hc',
}

/** A task action that Action Center performs as it would from its header toolbar (Save directly, the others through their dialog). */
export enum TaskAction {
  Save = 'save',
  Forward = 'forward',
  Reassign = 'reassign',
  Unassign = 'unassign',
}

/** Outcome of a {@link TaskAction}. */
export enum TaskActionStatus {
  /** Action Center performed the action. */
  Success = 'success',
  /**
   * Nothing changed: the user dismissed Action Center's dialog, the action was not allowed for this task or user,
   * or the Action Center API call failed. `errorMessage` says which.
   */
  Failed = 'failed',
}

/** The kind of user or group. Same as `TaskUserType` in `@uipath/uipath-typescript`. */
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

/** A user or group, as Action Center lists them. Same as `UserLoginInfo` in `@uipath/uipath-typescript`. */
export interface UserLoginInfo {
  name: string;
  surname: string;
  userName: string;
  emailAddress: string;
  displayName: string;
  id: number;
  type: TaskUserType;
}

/** Response returned by Action Center after a save, forward, reassign or unassign attempt. */
export type TaskActionResponse = {
  /** The action that was attempted. */
  action: TaskAction;
  /** Whether the action went through. */
  status: TaskActionStatus;
  /** Error code returned on failure, null otherwise. */
  errorCode: number | null;
  /** Human-readable error message returned on failure or cancellation, null on success. */
  errorMessage: string | null;
  /** Set only on a successful forward or reassign: the user or group the task now belongs to. */
  assignee?: UserLoginInfo;
};

/** Options for `init`. */
export interface ActionCenterOptions {
  /**
   * The task actions your app has its own buttons for. Action Center hides its header buttons for them on the
   * current task, and only these may be called from the app with `saveTask`, `forwardTask`, `reassignTask` or
   * `unassignTask`.
   */
  hideActions?: TaskAction[];
}

/** Options for `forwardTask`. */
export interface ForwardTaskOptions {
  /**
   * Username or email address to search for in Action Center's Forward dialog. If exactly one user or group in
   * the task's folder matches, it is selected; otherwise the matches are listed for the user to pick from.
   * The user still confirms, and can pick someone else. At most 64 characters after trimming; Action Center
   * ignores a longer one and opens the dialog with an empty search.
   */
  recipient?: string;
}

/** Options for `reassignTask`. */
export interface ReassignTaskOptions {
  /**
   * Username or email address to search for in Action Center's Reassign dialog. If exactly one user or group in
   * the task's folder matches, it is selected; otherwise the matches are listed for the admin to pick from.
   * The admin still confirms, and can pick someone else. At most 64 characters after trimming; Action Center
   * ignores a longer one and opens the dialog with an empty search.
   */
  recipient?: string;
}

/** Response returned by Action Center after a task completion attempt. This type is used by coded-action-app package */
export type TaskCompleteResponse = {
  /** Whether the task was completed successfully. */
  success: boolean,
  /** Error code returned on failure (0 when the user dismissed the confirmation), null when successful */
  errorCode: number | null,
  /** Human-readable error message returned on failure or cancellation, null when successful. */
  errorMessage: string | null,
}
