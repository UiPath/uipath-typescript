import {
  Task,
  TaskConfig,
  MessageSeverity,
  TaskAction,
  TaskActionResponse,
  ReassignTaskOptions,
  TaskCompleteResponse,
} from './types';
import { CodedActionAppServiceModel } from './coded-action-app.models';
import {
  ActionCenterEventNames,
  ActionCenterEventResponsePayload,
  HookInstruction,
  ReassignTaskHookOptions,
  TaskActionHookOptions,
  TaskActionRequest,
  TaskActionResponseWithHook,
  TaskCompleteHookOptions,
  TaskCompleteResponseWithHook,
  TaskWithCloudUserId,
} from './types.internal';
import { telemetryClient, track } from './telemetry';
import { loadFromMetaTags } from './telemetry/runtime';

const INIT_TIMEOUT = 3000;

/**
 * Service for bi-directional communication between coded action apps and Action Center
 */
export class CodedActionAppService implements CodedActionAppServiceModel {
  private readonly parentOrigin = new URLSearchParams(window.location.search).get('basedomain');
  private isCompletingTask = false;
  private isPerformingTaskAction = false;
  private currentTaskId: number | null = null;

  constructor() {
    const metaConfig = loadFromMetaTags();
    telemetryClient.initialize(
      metaConfig
        ? { ...metaConfig, orgId: metaConfig.orgName, tenantId: metaConfig.tenantName }
        : undefined,
    );
  }

  /**
   * Notifies Action Center that the task data has been changed by the user.
   * This is needed to enable the save button in Action Center when the task data has changed
   *
   * @param data - The updated data payload to send to Action Center.
   */
  setTaskData(data: unknown): void {
    this.sendMessageToParent(ActionCenterEventNames.DATACHANGED, data);
  }

  /**
   * Marks the current task as complete in Action Center.
   * Sends the final action and associated data to Action Center,
   * signalling that the user has finished interacting with the task.
   *
   * @param actionTaken - A string identifying the action the user performed (e.g. `"Approve"`, `"Reject"`).
   * @param data - The final data payload to submit alongside the completion event.
   *
   * @returns A promise that resolves with a {@link TaskCompleteResponse} object
   *   containing success and error message if any.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If a completeTask call is already in progress.
   */
  completeTask(actionTaken: string, data: unknown): Promise<TaskCompleteResponse>;
  @track('CodedActionApp.CompleteTask')
  completeTask(actionTaken: string, data: unknown, options?: TaskCompleteHookOptions): Promise<TaskCompleteResponseWithHook> {
    if (this.isCompletingTask) {
      return Promise.reject(new Error('A completeTask call is already in progress'));
    }
    this.isCompletingTask = true;

    const postActionHook = options?.postActionHook;
    const content = { data, action: actionTaken, hasPostActionHook: !!postActionHook };

    return new Promise<TaskCompleteResponseWithHook>((resolve, reject) => {
      if (!this.parentOrigin) {
        this.isCompletingTask = false;
        reject(new Error('Cannot complete task: basedomain query parameter is missing'));
        return;
      }

      const messageListener = async (event: MessageEvent<ActionCenterEventResponsePayload>) => {
        if (!this.isFromActionCenter(event)) return;
        if (event.data?.eventType !== ActionCenterEventNames.COMPLETERESPONSE) return;

        this.cleanup(messageListener);

        try {
          const { runPostActionHook: shouldRunHook, ...response } = event.data.content as TaskCompleteResponseWithHook & HookInstruction;
          // An older Action Center does not say, and cannot tell a cancel from a failure: run the hook only on success.
          const runsHook = shouldRunHook ?? response.success;
          if (runsHook && postActionHook) {
            await this.runPostActionHook(response, postActionHook);
          }
          resolve(response);
        } catch (error) {
          reject(error);
        } finally {
          this.isCompletingTask = false;
        }
      };

      window.addEventListener('message', messageListener);
      this.sendMessageToParent(ActionCenterEventNames.COMPLETE, content);
    });
  }

  /**
   * Displays a toast message inside Action Center.
   *
   * @param msg - The message text to display.
   * @param type - The severity/style of the message (`info`, `success`, `warning`, or `error`).
   */
  showMessage(msg: string, type: MessageSeverity): void {
    const content = {
      msg,
      type,
    }
    this.sendMessageToParent(ActionCenterEventNames.DISPLAYMESSAGE, content);
  }

  /**
   * Fetches the current opened task's details from Action Center.
   *
   * @returns A promise that resolves with a {@link Task} object
   *   containing task metadata and data.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If Action Center does not respond within the allotted timeout.
   */
  @track('CodedActionApp.GetTask')
  getTask(): Promise<Task> {
    return new Promise((resolve, reject) => {
      if (!this.parentOrigin) {
        reject(new Error('Cannot get task: basedomain query parameter is missing'));
        return;
      }

      const messageListener = (event: MessageEvent<ActionCenterEventResponsePayload>) => {
        if (!this.isFromActionCenter(event)) return;
        if (event.data?.eventType !== ActionCenterEventNames.LOADAPP) return;

        clearTimeout(timer);

        this.cleanup(messageListener);

        const task = event.data?.content as TaskWithCloudUserId;
        telemetryClient.setUserId(task?.cloudUserId ?? '');
        this.currentTaskId = task?.taskId ?? null;
        resolve(task);
      };

      const timer = setTimeout(() => {
        this.cleanup(messageListener);
        reject(new Error('Timeout: Task data not received from Action Center'));
      }, INIT_TIMEOUT);

      window.addEventListener('message', messageListener);
      this.sendMessageToParent(ActionCenterEventNames.INIT);
    });
  }

  /**
   * Tells Action Center which task actions (Save, Forward, Reassign, Unassign) your app has its own buttons for.
   * For the current task, Action Center then hides its own header buttons for those actions, so the user isn't
   * offered the same action twice. The app can call `saveTask`, `forwardTask`, `reassignTask` and `unassignTask`
   * only for the actions listed here.
   *
   * Call it once when the app loads, before or after `getTask`. Calling it again replaces the earlier list.
   *
   * @param config - The {@link TaskConfig}. List your app's actions in `handledActions`.
   */
  setTaskConfig(config: TaskConfig): void {
    this.sendMessageToParent(ActionCenterEventNames.SETTASKCONFIG, { handledActions: config.handledActions ?? [] });
  }

  /**
   * Saves the task's data in Action Center, as its header Save button does, without completing the task.
   *
   * @param data - The task data to save. Pass the full current task data.
   * @returns A promise that resolves with a {@link TaskActionResponse} once Action Center has saved (or failed to).
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   */
  saveTask(data: unknown): Promise<TaskActionResponse>;
  @track('CodedActionApp.SaveTask')
  saveTask(data: unknown, options?: TaskActionHookOptions): Promise<TaskActionResponseWithHook> {
    return this.performTaskAction(TaskAction.Save, options, data);
  }

  /**
   * Opens Action Center's Forward dialog for the current task, the same one as its header toolbar.
   *
   * @returns A promise that resolves with a {@link TaskActionResponse} once the user confirms or cancels the dialog.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   */
  forwardTask(): Promise<TaskActionResponse>;
  @track('CodedActionApp.ForwardTask')
  forwardTask(options?: TaskActionHookOptions): Promise<TaskActionResponseWithHook> {
    return this.performTaskAction(TaskAction.Forward, options);
  }

  /**
   * Opens Action Center's Reassign dialog for the current task. Only task admins can reassign;
   * for anyone else the promise resolves with status `failed`.
   *
   * @param options - Optional {@link ReassignTaskOptions}, e.g. a `recipient` (username or email) for the dialog to preselect.
   * @returns A promise that resolves with a {@link TaskActionResponse}; see {@link forwardTask}.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   */
  reassignTask(options?: ReassignTaskOptions): Promise<TaskActionResponse>;
  @track('CodedActionApp.ReassignTask')
  reassignTask(options?: ReassignTaskHookOptions): Promise<TaskActionResponseWithHook> {
    const recipient = options?.recipient?.trim();
    return this.performTaskAction(TaskAction.Reassign, options, undefined, recipient || undefined);
  }

  /**
   * Asks Action Center to unassign the current task, after its usual confirmation dialog.
   *
   * @returns A promise that resolves with a {@link TaskActionResponse}; see {@link forwardTask}.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   */
  unassignTask(): Promise<TaskActionResponse>;
  @track('CodedActionApp.UnassignTask')
  unassignTask(options?: TaskActionHookOptions): Promise<TaskActionResponseWithHook> {
    return this.performTaskAction(TaskAction.Unassign, options);
  }

  // TASKACTIONHOOKCOMPLETE is sent even if the hook throws, so Action Center does not wait for its timeout.
  private async runPostActionHook<T extends { postActionHookError?: unknown }>(
    response: T,
    postActionHook: (response: T) => Promise<void> | void,
  ): Promise<void> {
    try {
      await postActionHook(response);
    } catch (error) {
      response.postActionHookError = error;
    } finally {
      this.sendMessageToParent(ActionCenterEventNames.TASKACTIONHOOKCOMPLETE);
    }
  }

  private performTaskAction(
    action: TaskAction,
    options?: TaskActionHookOptions,
    data?: unknown,
    recipient?: string,
  ): Promise<TaskActionResponseWithHook> {
    if (!this.parentOrigin) {
      return Promise.reject(new Error(`Cannot ${action} task: basedomain query parameter is missing`));
    }
    if (this.currentTaskId === null) {
      return Promise.reject(new Error(`Cannot ${action} task: call getTask() first`));
    }
    if (this.isPerformingTaskAction) {
      return Promise.reject(new Error('A save, forward, reassign or unassign call is already in progress'));
    }
    this.isPerformingTaskAction = true;

    const postActionHook = options?.postActionHook;
    const request: TaskActionRequest = {
      action,
      taskId: this.currentTaskId,
      hasPostActionHook: !!postActionHook,
      ...(action === TaskAction.Save ? { data } : {}),
      ...(recipient ? { recipient } : {}),
    };

    return new Promise<TaskActionResponseWithHook>((resolve, reject) => {
      const messageListener = async (event: MessageEvent<ActionCenterEventResponsePayload>) => {
        if (!this.isFromActionCenter(event)) return;
        if (event.data?.eventType !== ActionCenterEventNames.TASKACTIONRESPONSE) return;

        this.cleanup(messageListener);

        try {
          const { runPostActionHook: shouldRunHook, ...response } = event.data.content as TaskActionResponseWithHook & HookInstruction;
          if (shouldRunHook && postActionHook) {
            await this.runPostActionHook(response, postActionHook);
          }
          resolve(response);
        } catch (error) {
          reject(error);
        } finally {
          this.isPerformingTaskAction = false;
        }
      };

      window.addEventListener('message', messageListener);
      this.sendMessageToParent(ActionCenterEventNames.TASKACTION, request);
    });
  }

  // Only Action Center's frame hosting this app may answer: the right origin, and the parent window itself
  private isFromActionCenter(event: MessageEvent): boolean {
    return event.origin === this.parentOrigin && event.source === window.parent;
  }

  /**
   * Removes the message event listener once a response is received or the timeout fires,
   * preventing memory leaks and duplicate handler invocations.
   */
  private cleanup(messageListener: (event: MessageEvent<ActionCenterEventResponsePayload>) => void): void {
    window.removeEventListener('message', messageListener);
  }

  /** 
   * Posts a structured message to the parent (Action Center) frame, pinned to the
   * `basedomain` origin. Skips the call if `basedomain` is absent.
   * On serialisation errors, forwards an error event which displays an error toast in Action Center
   *
   * @param eventType - The {@link ActionCenterEventNames} event identifier to send.
   * @param content - Optional payload to include with the event.
   */
  private sendMessageToParent(eventType: string, content?: unknown): void {
    if (window.parent && this.parentOrigin) {
      try {
        window.parent.postMessage(
          { eventType, content },
          this.parentOrigin,
        );
      } catch (error) {
        window.parent.postMessage(
          {
            eventType: ActionCenterEventNames.ERROR,
            content: {
              errorData: error,
            }
          },
          this.parentOrigin
        );
      }
    }
  }

}
