import { Task, TaskAction, TaskActionResponse, TaskCompleteResponse } from "./types";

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
  SETTASKCONFIG = 'AC.setTaskConfig',
}

/**
 * Sent by Action Center with every task action and completion response, and stripped before the response
 * reaches the app: true exactly when Action Center waits for the post-action hook, so the hook runs only then
 * (never after a dismissed dialog, which the app sees as a failure).
 */
export type HookInstruction = { runPostActionHook?: boolean };

export type TaskActionRequest = {
  action: TaskAction;
  /** Action Center refuses the request if this no longer matches the task on screen. */
  taskId: number;
  hasPostActionHook: boolean;
  /** The task data to save, from `saveTask(data)`. Sent only when `action` is Save; the other actions carry no data. */
  data?: unknown;
  /** Reassign only: the username or email address the app asked Action Center's dialog to preselect. */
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
