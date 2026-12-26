import {
  Task,
  MessageSeverity,
  TaskActionResponse,
  ForwardTaskOptions,
  ActionCenterOptions,
  ReassignTaskOptions,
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
   *   containing success and error message if any. Rejects if the page has no `basedomain`
   *   query parameter, or another completeTask call is still running.
   * @example
   * ```typescript
   * // Approve a task
   * const result = await service.completeTask('Approve', { approved: true, notes: 'Looks good' });
   *
   * if (!result.success) {
   *   console.error(`Failed (code ${result.errorCode}): ${result.errorMessage}`);
   * }
   * ```
   * @example
   * ```typescript
   * // Reject a task
   * const result = await service.completeTask('Reject', { approved: false, reason: 'Missing info' });
   *
   * if (!result.success) {
   *   console.error(`Failed (code ${result.errorCode}): ${result.errorMessage}`);
   * }
   * ```
   */
  completeTask(actionTaken: string, data: unknown): Promise<TaskCompleteResponse>;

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
   *   containing task metadata and data. Rejects if the page has no `basedomain`
   *   query parameter, or Action Center does not respond in time.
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
   * Configures how Action Center behaves around your app for the current task.
   *
   * `hideActions` lists the task actions (Save, Forward, Reassign, Unassign) your app has its own buttons
   * for. Action Center hides its own header buttons for those actions, so the user isn't offered the same action
   * twice. The app can call `saveTask`, `forwardTask`, `reassignTask` and `unassignTask` only for the actions
   * listed here.
   *
   * Call it once when the app loads, before or after `getTask`. Calling it again replaces the earlier
   * configuration. Until it is called, Action Center shows all its buttons and refuses these calls from the app.
   *
   * @param options - What to change in Action Center for this task.
   * @example
   * ```typescript
   * import { TaskAction } from '@uipath/coded-action-app';
   *
   * // The app has its own Save and Forward buttons: hide Action Center's for this task
   * service.init({ hideActions: [TaskAction.Save, TaskAction.Forward] });
   * ```
   */
  init(options?: ActionCenterOptions): void;

  /**
   * Directly saves the task's data without completing it, like Action Center's Save button. If Save isn't allowed
   * for this task, the call resolves with status `failed`.
   *
   * @param data - The task data to save. Pass the full current task data.
   * @returns A promise that resolves with a {@link TaskActionResponse} once Action Center has saved (or failed to).
   *   Rejects if the page has no `basedomain` query parameter, `getTask()` has not resolved yet, or another
   *   save, forward, reassign or unassign call is still running.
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
  saveTask(data: unknown): Promise<TaskActionResponse>;

  /**
   * Opens Action Center's Forward dialog for the current task, like its Forward button. If Forward isn't
   * allowed for this task, the call resolves with status `failed`. After a successful forward, Action Center
   * moves on to the next task, which unloads the app.
   *
   * Forward is a save and a reassign in a single operation: the task's data and its new assignee are sent to
   * Action Center in one request, so the task is never left saved but not reassigned, or the other way round.
   * If the app has sent changes with `setTaskData` that are not saved yet, the dialog warns the user and offers
   * "Save and Forward", which saves the latest data and forwards, or "Forward", which forwards without them.
   * You don't need to call `saveTask` first.
   *
   * Pass a `recipient` (a username or email address) to start the dialog's assignee search with it. If exactly
   * one user or group in the task's folder matches, it is selected; otherwise the matches are listed for the
   * user to pick from. The user still confirms.
   *
   * @param options - Optional forward options, e.g. the `recipient` to search for.
   * @returns A promise that resolves with a {@link TaskActionResponse} after the user confirms or cancels the dialog.
   *   Rejects if the page has no `basedomain` query parameter, `getTask()` has not resolved yet, or another
   *   save, forward, reassign or unassign call is still running.
   * @example
   * ```typescript
   * // Let the user pick the assignee
   * await service.forwardTask();
   * ```
   * @example
   * ```typescript
   * import { TaskActionStatus } from '@uipath/coded-action-app';
   *
   * // Start the search with the assignee the app suggests
   * const result = await service.forwardTask({ recipient: 'jane.doe@example.com' });
   * if (result.status === TaskActionStatus.Success) {
   *   console.log(`Forwarded to ${result.assignee?.displayName}`);
   * }
   * ```
   */
  forwardTask(options?: ForwardTaskOptions): Promise<TaskActionResponse>;

  /**
   * Opens Action Center's Reassign dialog for the current task. Only task admins can reassign;
   * for anyone else the call resolves with status `failed`.
   *
   * Pass a `recipient` (a username or email address) to start the dialog's assignee search with it. If exactly
   * one user or group in the task's folder matches, it is selected; otherwise the matches are listed for the
   * admin to pick from. The admin still confirms.
   *
   * @param options - Optional reassign options, e.g. the `recipient` to search for.
   * @returns A promise that resolves with a {@link TaskActionResponse} after the user confirms or cancels the dialog.
   *   Rejects if the page has no `basedomain` query parameter, `getTask()` has not resolved yet, or another
   *   save, forward, reassign or unassign call is still running.
   * @example
   * ```typescript
   * // Let the admin pick the assignee
   * await service.reassignTask();
   * ```
   * @example
   * ```typescript
   * import { TaskActionStatus } from '@uipath/coded-action-app';
   *
   * // Start the search with the assignee the app suggests
   * const result = await service.reassignTask({ recipient: 'jane.doe@example.com' });
   * if (result.status === TaskActionStatus.Success) {
   *   console.log(`Reassigned to ${result.assignee?.displayName}`);
   * }
   * ```
   */
  reassignTask(options?: ReassignTaskOptions): Promise<TaskActionResponse>;

  /**
   * Asks Action Center to unassign the current task, after its usual confirmation dialog. Allowed when
   * the task is assigned to the current user, or for a task admin in the admin view.
   *
   * @returns A promise that resolves with a {@link TaskActionResponse} after the user confirms or cancels the dialog.
   *   Rejects if the page has no `basedomain` query parameter, `getTask()` has not resolved yet, or another
   *   save, forward, reassign or unassign call is still running.
   * @example
   * ```typescript
   * import { TaskActionStatus } from '@uipath/coded-action-app';
   *
   * const result = await service.unassignTask();
   *
   * if (result.status === TaskActionStatus.Failed) {
   *   console.error(result.errorMessage);
   * }
   * ```
   */
  unassignTask(): Promise<TaskActionResponse>;
}
