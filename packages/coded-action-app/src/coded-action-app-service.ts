import {
  Task,
  MessageSeverity,
  TaskAction,
  TaskActionResponse,
  ForwardTaskOptions,
  ReassignTaskOptions,
  TaskCompleteResponse,
} from './types';
import { CodedActionAppServiceModel } from './coded-action-app.models';
import {
  ActionCenterEventNames,
  ActionCenterEventResponsePayload,
  HookInstruction,
  ForwardTaskHookOptions,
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

  setTaskData(data: unknown): void {
    this.sendMessageToParent(ActionCenterEventNames.DATACHANGED, data);
  }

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

  showMessage(msg: string, type: MessageSeverity): void {
    const content = {
      msg,
      type,
    }
    this.sendMessageToParent(ActionCenterEventNames.DISPLAYMESSAGE, content);
  }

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

  setHandledActions(actions: TaskAction[]): void {
    this.sendMessageToParent(ActionCenterEventNames.SETHANDLEDACTIONS, { handledActions: actions });
  }

  saveTask(data: unknown): Promise<TaskActionResponse>;
  @track('CodedActionApp.SaveTask')
  saveTask(data: unknown, options?: TaskActionHookOptions): Promise<TaskActionResponseWithHook> {
    return this.performTaskAction(TaskAction.Save, options, data);
  }

  forwardTask(options?: ForwardTaskOptions): Promise<TaskActionResponse>;
  @track('CodedActionApp.ForwardTask')
  forwardTask(options?: ForwardTaskHookOptions): Promise<TaskActionResponseWithHook> {
    const recipient = options?.recipient?.trim();
    return this.performTaskAction(TaskAction.Forward, options, undefined, recipient || undefined);
  }

  reassignTask(options?: ReassignTaskOptions): Promise<TaskActionResponse>;
  @track('CodedActionApp.ReassignTask')
  reassignTask(options?: ReassignTaskHookOptions): Promise<TaskActionResponseWithHook> {
    const recipient = options?.recipient?.trim();
    return this.performTaskAction(TaskAction.Reassign, options, undefined, recipient || undefined);
  }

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
      console.warn('postActionHook threw; error captured in response.postActionHookError:', error);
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
