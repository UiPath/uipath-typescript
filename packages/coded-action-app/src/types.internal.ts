import { Task, TaskAction, TaskActionResponse, TaskCompleteResponse } from "./types";

export enum ActionCenterEventNames {
  INIT = 'AC.init',
  COMPLETE = 'AC.complete',
  DATACHANGED = 'AC.dataChanged',
  LOADAPP = 'AC.loadApp',
  ERROR = 'AC.error',
  DISPLAYMESSAGE = 'AC.displayMessage',
  COMPLETERESPONSE = 'AC.completeResponse',
  SAVE = 'AC.save',
  FORWARD = 'AC.forward',
  REASSIGN = 'AC.reassign',
  UNASSIGN = 'AC.unassign',
  TASKACTIONRESPONSE = 'AC.taskActionResponse',
  TASKACTIONHOOKCOMPLETE = 'AC.taskActionHookComplete',
  APPERROR = 'AC.appError',
}

export enum AppErrorKind {
  UncaughtError = 'uncaughtError',
  UnhandledRejection = 'unhandledRejection',
  ConsoleError = 'consoleError',
}

/** An error in the app, sent to Action Center's diagnostic log. */
export type AppErrorReport = {
  kind: AppErrorKind;
  message: string;
  /** ISO time the error happened in the app. */
  time: string;
  stack?: string;
};

export const TASK_ACTION_EVENTS: Record<TaskAction, ActionCenterEventNames> = {
  [TaskAction.Save]: ActionCenterEventNames.SAVE,
  [TaskAction.Forward]: ActionCenterEventNames.FORWARD,
  [TaskAction.Reassign]: ActionCenterEventNames.REASSIGN,
  [TaskAction.Unassign]: ActionCenterEventNames.UNASSIGN,
};

export type TaskActionRequest = {
  /** Action Center refuses the request if this no longer matches the task on screen. */
  taskId: number;
  hasPostActionHook: boolean;
  /** SAVE only. */
  data?: unknown;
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
