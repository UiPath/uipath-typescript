import {
  Task,
  TaskConfig,
  MessageSeverity,
  TaskAction,
  TaskActionOptions,
  TaskActionResponse,
  TaskCompleteOptions,
  TaskCompleteResponse,
} from './types';
import { CodedActionAppServiceModel } from './coded-action-app.models';
import {
  ActionCenterEventNames,
  ActionCenterEventResponsePayload,
  HookInstruction,
  TaskActionRequest,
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
   * @param options - Optional {@link TaskCompleteOptions}, e.g. a `postActionHook` to run after the completion succeeds or fails.
   *
   * @returns A promise that resolves with a {@link TaskCompleteResponse} object
   *   containing success and error message if any, and, unless it was cancelled, once its `postActionHook` has finished.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If a completeTask call is already in progress.
   */
  @track('CodedActionApp.CompleteTask')
  completeTask(actionTaken: string, data: unknown, options?: TaskCompleteOptions): Promise<TaskCompleteResponse> {
    if (this.isCompletingTask) {
      return Promise.reject(new Error('A completeTask call is already in progress'));
    }
    this.isCompletingTask = true;

    const postActionHook = options?.postActionHook;
    const content = { data, action: actionTaken, hasPostActionHook: !!postActionHook };

    return new Promise<TaskCompleteResponse>((resolve, reject) => {
      if (!this.parentOrigin) {
        this.isCompletingTask = false;
        reject(new Error('Cannot complete task: basedomain query parameter is missing'));
        return;
      }

      const messageListener = async (event: MessageEvent<ActionCenterEventResponsePayload>) => {
        if (event.origin !== this.parentOrigin) return;
        if (event.data?.eventType !== ActionCenterEventNames.COMPLETERESPONSE) return;
        const { runPostActionHook: shouldRunHook, ...response } = event.data.content as TaskCompleteResponse & HookInstruction;

        this.cleanup(messageListener);

        // An older Action Center does not say, and cannot tell a cancel from a failure: run the hook only on success.
        const runsHook = shouldRunHook ?? response.success;
        if (runsHook && postActionHook) {
          await this.runPostActionHook(response, postActionHook);
        }

        this.isCompletingTask = false;
        resolve(response);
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
        if (event.origin !== this.parentOrigin) return;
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
   * Tells Action Center how the app works with the current task, e.g. which actions it provides its own
   * buttons for. Call it when the app loads, before or after `getTask`; each call replaces the previous one.
   *
   * @param config - The {@link TaskConfig}. `handledActions` hides Action Center's matching header buttons,
   *   and only those actions may then be called from the app.
   */
  setTaskConfig(config: TaskConfig): void {
    this.sendMessageToParent(ActionCenterEventNames.SETTASKCONFIG, { handledActions: config?.handledActions ?? [] });
  }

  /**
   * Saves the task's data in Action Center, as its header Save button does, without completing the task.
   *
   * @param data - The task data to save. Pass the full current task data.
   * @param options - Optional {@link TaskActionOptions}, e.g. a `postActionHook` to also save the data in your own system.
   * @returns A promise that resolves with a {@link TaskActionResponse} once Action Center has saved (or failed to),
   *   and, unless it was cancelled, once its `postActionHook` has finished.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   */
  @track('CodedActionApp.SaveTask')
  saveTask(data: unknown, options?: TaskActionOptions): Promise<TaskActionResponse> {
    return this.performTaskAction(TaskAction.Save, options, data);
  }

  /**
   * Opens Action Center's Forward dialog for the current task, the same one as its header toolbar.
   *
   * @param options - Optional {@link TaskActionOptions}, e.g. a `postActionHook` to run after the forward succeeds or fails.
   * @returns A promise that resolves with a {@link TaskActionResponse} once the user confirms or cancels
   *   the dialog, and, unless it was cancelled, once its `postActionHook` has finished.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   */
  @track('CodedActionApp.ForwardTask')
  forwardTask(options?: TaskActionOptions): Promise<TaskActionResponse> {
    return this.performTaskAction(TaskAction.Forward, options);
  }

  /**
   * Opens Action Center's Reassign dialog for the current task. Only task admins can reassign;
   * for anyone else the promise resolves with status `failed`.
   *
   * @param options - Optional {@link TaskActionOptions}, e.g. a `postActionHook` to run after the reassign succeeds or fails.
   * @returns A promise that resolves with a {@link TaskActionResponse}; see {@link forwardTask}.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   */
  @track('CodedActionApp.ReassignTask')
  reassignTask(options?: TaskActionOptions): Promise<TaskActionResponse> {
    return this.performTaskAction(TaskAction.Reassign, options);
  }

  /**
   * Asks Action Center to unassign the current task, after its usual confirmation dialog.
   *
   * @param options - Optional {@link TaskActionOptions}, e.g. a `postActionHook` to run after the unassign succeeds or fails.
   * @returns A promise that resolves with a {@link TaskActionResponse}; see {@link forwardTask}.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   */
  @track('CodedActionApp.UnassignTask')
  unassignTask(options?: TaskActionOptions): Promise<TaskActionResponse> {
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

  private performTaskAction(action: TaskAction, options?: TaskActionOptions, data?: unknown): Promise<TaskActionResponse> {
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
    };

    return new Promise<TaskActionResponse>((resolve) => {
      const messageListener = async (event: MessageEvent<ActionCenterEventResponsePayload>) => {
        if (event.origin !== this.parentOrigin) return;
        if (event.data?.eventType !== ActionCenterEventNames.TASKACTIONRESPONSE) return;
        const { runPostActionHook: shouldRunHook, ...response } = event.data.content as TaskActionResponse & HookInstruction;

        this.cleanup(messageListener);

        if (shouldRunHook && postActionHook) {
          await this.runPostActionHook(response, postActionHook);
        }

        this.isPerformingTaskAction = false;
        resolve(response);
      };

      window.addEventListener('message', messageListener);
      this.sendMessageToParent(ActionCenterEventNames.TASKACTION, request);
    });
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
