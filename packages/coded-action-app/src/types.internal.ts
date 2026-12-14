import { ForwardTaskOptions, ReassignTaskOptions, Task, TaskAction, TaskActionResponse, TaskCompleteResponse } from "./types";

export enum ActionCenterEventNames {
  INIT = 'AC.init',
  COMPLETE = 'AC.complete',
  DATACHANGED = 'AC.dataChanged',
  LOADAPP = 'AC.loadApp',
  ERROR = 'AC.error',
  DISPLAYMESSAGE = 'AC.displayMessage',
  COMPLETERESPONSE = 'AC.completeResponse',
  TASKACTION = 'AC.taskAction',
  TASKACTIONRESPONSE = 'AC.taskActionResponse',
  TASKACTIONHOOKCOMPLETE = 'AC.taskActionHookComplete',
  SETHANDLEDACTIONS = 'AC.setHandledActions',
}

/**
 * Sent by Action Center with every task action and completion response, and stripped before the response
 * reaches the app: true exactly when Action Center waits for the post-action hook, so the hook runs only then
 * (never after a dismissed dialog, which the app sees as a failure).
 */
export type HookInstruction = { runPostActionHook?: boolean };

/*
 * Post-action hooks: internal, so not exported or in the public signatures, but the service methods accept them.
 * A hook runs after the action succeeds or fails, while Action Center keeps the task locked (at most 30 seconds).
 * If it throws, the response gets postActionHookError; the action is never undone.
 */

/** A task-action response, as the SDK resolves it when a hook was passed. */
export type TaskActionResponseWithHook = TaskActionResponse & { postActionHookError?: unknown };

/** A completion response, as the SDK resolves it when a hook was passed. */
export type TaskCompleteResponseWithHook = TaskCompleteResponse & { postActionHookError?: unknown };

/** Hook options for saveTask, forwardTask, reassignTask and unassignTask. */
export type TaskActionHookOptions = {
  postActionHook?: (response: TaskActionResponseWithHook) => Promise<void> | void;
};

/** Hook options for completeTask. */
export type TaskCompleteHookOptions = {
  postActionHook?: (response: TaskCompleteResponseWithHook) => Promise<void> | void;
};

/** forwardTask's options, plus the hook. */
export type ForwardTaskHookOptions = ForwardTaskOptions & TaskActionHookOptions;

/** reassignTask's options, plus the hook. */
export type ReassignTaskHookOptions = ReassignTaskOptions & TaskActionHookOptions;

export type TaskActionRequest = {
  action: TaskAction;
  /** Action Center refuses the request if this no longer matches the task on screen. */
  taskId: number;
  hasPostActionHook: boolean;
  /** The task data to save, from `saveTask(data)`. Sent only when `action` is Save; the other actions carry no data. */
  data?: unknown;
  /** Forward and reassign only: the username or email address Action Center's dialog starts its search with. */
  recipient?: string;
};

/**
 * Task content as delivered by Action Center on the `LOADAPP` event. Carries
 * the hidden `cloudUserId` that is reported as `CloudUserId` on telemetry
 * events but is intentionally absent from the public {@link Task} contract.
 */
export type TaskWithCloudUserId = Task & { cloudUserId?: string };

export type ActionCenterEventResponsePayload = {
  eventType: ActionCenterEventNames;
  content: TaskWithCloudUserId | TaskCompleteResponse | TaskActionResponse;
};
