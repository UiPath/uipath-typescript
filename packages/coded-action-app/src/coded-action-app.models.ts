import {
  Task,
  TaskConfig,
  MessageSeverity,
  TaskActionOptions,
  TaskActionResponse,
  ReassignTaskOptions,
  TaskCompleteOptions,
  TaskCompleteResponse,
} from './types';

/**
 * Service for bi-directional communication between coded action apps and Action Center
 *
 * ### Usage
 *
 * ```typescript
 * import { CodedActionApp } from '@uipath/coded-action-app';
 *
 * const service = new CodedActionApp();
 * ```
 */
export interface CodedActionAppServiceModel {

  /**
   * Notifies Action Center that the task data has been changed by the user.
   * This is needed to enable the save button in Action Center when the task data has changed
   *
   * @param data - The updated data payload to send to Action Center.
   * @example
   * ```typescript
   * // Call whenever the user modifies the form. Make sure to pass the full current task data
   * service.setTaskData({ name: 'John', approved: true, notes: 'Looks good' });
   * ```
   */
  setTaskData(data: unknown): void;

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
   * @example
   * ```typescript
   * // Approve a task
   * const result = await service.completeTask('Approve', { approved: true, notes: 'Looks good' });
   *
   * if (!result.success) {
   *   console.error(`Failed (code ${result.errorCode}): ${result.errorMessage}`);
   * }
   *
   * // Reject a task
   * const result = await service.completeTask('Reject', { approved: false, reason: 'Missing info' });
   *
   * if (!result.success) {
   *   console.error(`Failed (code ${result.errorCode}): ${result.errorMessage}`);
   * }
   * ```
   */
  completeTask(actionTaken: string, data: unknown, options?: TaskCompleteOptions): Promise<TaskCompleteResponse>;

  /**
   * Displays a toast message inside Action Center.
   *
   * @param msg - The message text to display.
   * @param type - The severity/style of the message (`info`, `success`, `warning`, or `error`).
   * @example
   * ```typescript
   * import { MessageSeverity } from '@uipath/coded-action-app';
   *
   * service.showMessage('Submitted successfully', MessageSeverity.Success);
   * service.showMessage('Submission failed', MessageSeverity.Error);
   * service.showMessage('Please review the details', MessageSeverity.Warning);
   * service.showMessage('Auto-saved', MessageSeverity.Info);
   * ```
   */
  showMessage(msg: string, type: MessageSeverity): void;

  /**
   * Fetches the current opened task's details from Action Center.
   *
   * @returns A promise that resolves with a {@link Task} object
   *   containing task metadata and data.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If Action Center does not respond within the allotted timeout.
   * @example
   * ```typescript
   * // Call once when the app loads
   * const task = await service.getTask();
   *
   * console.log(task.taskId);     // number
   * console.log(task.title);      // string
   * console.log(task.status);     // TaskStatus enum
   * console.log(task.isReadOnly); // boolean — disable editing if true
   * console.log(task.data);       // the task's form data
   * console.log(task.folderId);   // number
   * console.log(task.folderName); // string
   * console.log(task.jobKey);     // string | null — GUID key of the job that created the task
   * console.log(task.theme);      // Theme enum — current Action Center UI theme
   *
   * // Disable the form when task is read-only
   * if (task.isReadOnly) {
   *   disableForm();
   * }
   * ```
   */
  getTask(): Promise<Task>;

  /**
   * Tells Action Center how the app works with the current task. Call it when the app loads, before or
   * after `getTask`; each call replaces the previous one.
   *
   * @param config - The {@link TaskConfig}, e.g. `handledActions`: the actions your app provides its own
   *   buttons for. Action Center hides its matching header buttons, and only these may be called from the app.
   * @example
   * ```typescript
   * import { TaskAction } from '@uipath/coded-action-app';
   *
   * // The app has its own Save and Forward buttons: hide Action Center's for this task
   * service.setTaskConfig({ handledActions: [TaskAction.Save, TaskAction.Forward] });
   * ```
   */
  setTaskConfig(config: TaskConfig): void;

  /**
   * Saves the task's data in Action Center, as its header Save button does, without completing the task.
   * Action Center applies the Save button's rules: the task must be pending, assigned to the current user,
   * not read-only, and saving must be enabled. Otherwise the call resolves with status `failed`.
   * The task stays open afterwards.
   *
   * @param data - The task data to save. Pass the full current task data.
   * @returns A promise that resolves with a {@link TaskActionResponse} once Action Center has saved (or failed to).
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   * @example
   * ```typescript
   * import { TaskActionStatus } from '@uipath/coded-action-app';
   *
   * const result = await service.saveTask(formData);
   *
   * if (result.status === TaskActionStatus.Failed) {
   *   console.error(`Save failed (code ${result.errorCode}): ${result.errorMessage}`);
   * }
   * ```
   */
  saveTask(data: unknown, options?: TaskActionOptions): Promise<TaskActionResponse>;

  /**
   * Opens Action Center's Forward dialog for the current task, the same dialog as its header toolbar.
   * Action Center applies its usual rules: the task must be pending, assigned to the current user,
   * not read-only, and forwarding must be enabled. Otherwise the call resolves with status `failed`.
   * After a successful forward Action Center moves on to the next task, which unloads the app.
   *
   * @returns A promise that resolves with a {@link TaskActionResponse} after the user confirms or cancels the dialog.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   * @example
   * ```typescript
   * import { TaskActionStatus } from '@uipath/coded-action-app';
   *
   * const result = await service.forwardTask();
   *
   * if (result.status === TaskActionStatus.Success) {
   *   console.log(`Forwarded to ${result.assignee?.displayName}`);
   * }
   * ```
   */
  forwardTask(options?: TaskActionOptions): Promise<TaskActionResponse>;

  /**
   * Opens Action Center's Reassign dialog for the current task. Only task admins can reassign;
   * for anyone else the call resolves with status `failed`.
   *
   * Pass a `recipient` (a username or email address) to have the dialog open with that user or group already
   * selected; the admin still confirms. If nobody in the task's folder matches, the dialog says so and the
   * admin picks the assignee.
   *
   * @param options - Optional {@link ReassignTaskOptions}, e.g. the `recipient` to preselect.
   * @returns A promise that resolves with a {@link TaskActionResponse} after the user confirms or cancels the dialog.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   * @example
   * ```typescript
   * // Let the admin pick the assignee
   * await service.reassignTask();
   *
   * // Preselect the assignee the app suggests
   * const result = await service.reassignTask({ recipient: 'jane.doe@example.com' });
   * ```
   */
  reassignTask(options?: ReassignTaskOptions): Promise<TaskActionResponse>;

  /**
   * Asks Action Center to unassign the current task, after its usual confirmation dialog. Allowed when
   * the task is assigned to the current user, or for a task admin in the admin view.
   *
   * @returns A promise that resolves with a {@link TaskActionResponse} after the user confirms or cancels the dialog.
   * @throws {Error} If the host origin (`basedomain` query parameter) is missing.
   * @throws {Error} If `getTask()` has not resolved yet.
   * @throws {Error} If a save / forward / reassign / unassign call is already in progress.
   * @example
   * ```typescript
   * const result = await service.unassignTask();
   * ```
   */
  unassignTask(options?: TaskActionOptions): Promise<TaskActionResponse>;
}
