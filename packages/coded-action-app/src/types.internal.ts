import { Task, TaskAction, TaskActionResponse, TaskCompleteResponse } from "./types";

export enum ActionCenterEventNames {
  INIT = 'AC.init',
  COMPLETE = 'AC.complete',
  DATACHANGED = 'AC.dataChanged',
  LOADAPP = 'AC.loadApp',
  ERROR = 'AC.error',
  DISPLAYMESSAGE = 'AC.displayMessage',
  COMPLETERESPONSE = 'AC.completeResponse',
  FORWARD = 'AC.forward',
  REASSIGN = 'AC.reassign',
  UNASSIGN = 'AC.unassign',
  TASKACTIONRESPONSE = 'AC.taskActionResponse',
  TASKACTIONHOOKCOMPLETE = 'AC.taskActionHookComplete',
}

/** The event the app sends to ask Action Center to perform each {@link TaskAction}. */
export const TASK_ACTION_EVENTS: Record<TaskAction, ActionCenterEventNames> = {
  [TaskAction.Forward]: ActionCenterEventNames.FORWARD,
  [TaskAction.Reassign]: ActionCenterEventNames.REASSIGN,
  [TaskAction.Unassign]: ActionCenterEventNames.UNASSIGN,
};

/** Sent with FORWARD / REASSIGN / UNASSIGN. */
export type TaskActionRequest = {
  /** Echoed back on TASKACTIONRESPONSE and sent with TASKACTIONHOOKCOMPLETE so both sides match the right request. */
  requestId: string;
  /** The task the app was loaded for. Action Center refuses the request if it no longer matches the task on screen. */
  taskId: number;
  /** When true, Action Center waits for TASKACTIONHOOKCOMPLETE before moving on to the next task. */
  hasPostActionHook: boolean;
};

/** TASKACTIONRESPONSE content as Action Center sends it, carrying the request's id. */
export type TaskActionResponseWithRequestId = TaskActionResponse & { requestId: string | null };

/**
 * Task content as delivered by Action Center on the `LOADAPP` event. Carries
 * the hidden `cloudUserId` that is reported as `CloudUserId` on telemetry
 * events but is intentionally absent from the public {@link Task} contract.
 */
export type TaskWithCloudUserId = Task & { cloudUserId?: string };

export type ActionCenterEventResponsePayload = {
  eventType: ActionCenterEventNames;
  content: TaskWithCloudUserId | TaskCompleteResponse | TaskActionResponseWithRequestId;
};
