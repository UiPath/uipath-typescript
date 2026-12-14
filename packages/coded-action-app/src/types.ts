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

/** The user or group a forward or reassign gave the task to. */
export type TaskAssignee = {
  /** Orchestrator id of the user or group. */
  id: number;
  /** Identity key of the user or group, when Action Center has one. */
  key: string | null;
  /** Name shown in Action Center's user picker. */
  displayName: string;
  /** Email address, when known. Usually null for a group. */
  emailAddress: string | null;
  /** True when a directory group was picked: the task is then offered to everyone in it. */
  isGroup: boolean;
};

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
  /** Set only on a successful forward or reassign: who the task now belongs to. */
  assignee?: TaskAssignee;
  /**
   * Set only when a `postActionHook` was passed, the action succeeded or failed, and the hook threw or rejected.
   * Action Center never undoes or retries the action because of it.
   *
   * @internal
   */
  postActionHookError?: unknown;
};

/** How the app works with Action Center for the current task, set with `setTaskConfig`. */
export type TaskConfig = {
  /**
   * The actions your app provides its own buttons for. Action Center hides its header buttons for them,
   * for this task, so the user is not offered the same action twice. Only the actions listed here may be
   * called from the app: `saveTask`, `forwardTask`, `reassignTask` or `unassignTask` for any other action
   * resolves with status `failed`, and that action stays with Action Center's header button.
   * Until `setTaskConfig` is called, Action Center shows all its buttons and refuses these calls.
   */
  handledActions?: TaskAction[];
};

/**
 * Options for `saveTask`, `forwardTask`, `reassignTask` and `unassignTask`.
 *
 * @internal
 */
export type TaskActionOptions = {
  /**
   * Runs after Action Center reports that the action succeeded or failed, while the task is still on screen
   * (for example, to write the outcome to your own system); check `response.status` to tell which.
   * Action Center keeps the task locked until the hook resolves or rejects, or for at most 30 seconds
   * (`POST_ACTION_HOOK_TIMEOUT_MS`). After a successful forward, reassign or unassign it then moves on
   * to the next task; after a save or a failure it simply unlocks. It is not called when the user dismisses Action Center's dialog.
   */
  postActionHook?: (response: TaskActionResponse) => Promise<void> | void;
};

/** Options for `reassignTask`. */
export type ReassignTaskOptions = {
  /**
   * Username or email address of the user or group to preselect in Action Center's Reassign dialog. The admin
   * still confirms, and can pick someone else. If nobody in the task's folder matches, nothing is preselected.
   */
  recipient?: string;
  /**
   * As in {@link TaskActionOptions}.
   *
   * @internal
   */
  postActionHook?: TaskActionOptions['postActionHook'];
};

/**
 * How long Action Center waits for a `postActionHook` before it moves on to the next task.
 *
 * @internal
 */
export const POST_ACTION_HOOK_TIMEOUT_MS = 30_000;

/** Response returned by Action Center after a task completion attempt. This type is used by coded-action-app package */
export type TaskCompleteResponse = {
  /** Whether the task was completed successfully. */
  success: boolean,
  /** Error code returned on failure (0 when the user dismissed the confirmation), null when successful */
  errorCode: number | null,
  /** Human-readable error message returned on failure or cancellation, null when successful. */
  errorMessage: string | null,
  /**
   * Set only when a `postActionHook` was passed, the completion succeeded or failed, and the hook threw or rejected.
   * Action Center never undoes or retries the completion because of it.
   *
   * @internal
   */
  postActionHookError?: unknown,
}

/**
 * Options for `completeTask`.
 *
 * @internal
 */
export type TaskCompleteOptions = {
  /**
   * Runs after Action Center reports that the completion succeeded or failed, while the task is still on screen
   * (for example, to write the outcome to your own system); check `response.success` to tell which.
   * Action Center keeps the task locked until the hook resolves or rejects, or for at most 30 seconds
   * (`POST_ACTION_HOOK_TIMEOUT_MS`). After a successful completion it then moves on to the next task;
   * after a failure it simply unlocks. It is not called when the user dismisses Action Center's dialog.
   *
   * @internal
   */
  postActionHook?: (response: TaskCompleteResponse) => Promise<void> | void,
}
