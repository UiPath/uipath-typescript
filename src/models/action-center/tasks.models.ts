import type {
  RawTaskCreateResponse,
  RawTaskDataGetResponse,
  RawTaskGetResponse,
  RawTaskCommentGetResponse,
  Tag,
  TaskAssignmentOptions,
  TaskAssignmentResponse,
  TaskCompletionOptions,
  TaskCompleteOptions,
  TaskAssignOptions,
  TaskEditMetadataOptions,
  TaskGetAllOptions,
  TaskGetAllForCaseAppOptions,
  TaskAssignForCaseAppOptions,
  TaskAssignmentForCaseAppOptions,
  TaskAssignmentForCaseAppResponse,
  TaskGetByIdOptions,
  TaskGetSchemaResponse,
  TaskCreateOptions,
  TaskGetUsersOptions,
  TaskCommentGetByTaskIdOptions,
  TaskSaveDataOptions,
  TaskSchemaGetResponse,
  UserLoginInfo
} from './tasks.types';
import { FolderScopedOptions, OperationResponse } from '../common/types';
import type { TaskBoundOperations } from './tasks.internal-types';
import { PaginatedResponse, NonPaginatedResponse, HasPaginationOptions } from '../../utils/pagination';

/**
 * Service for managing UiPath Action Center
 *
 * Tasks are task-based automation components that can be integrated into applications and processes. They represent discrete units of work that can be triggered and monitored through the UiPath API. [UiPath Action Center Guide](https://docs.uipath.com/automation-cloud/docs/actions)
 *
 * ### Usage
 *
 * Prerequisites: Initialize the SDK first - see [Getting Started](/uipath-typescript/getting-started/#import-initialize)
 *
 * ```typescript
 * import { Tasks } from '@uipath/uipath-typescript/tasks';
 *
 * const tasks = new Tasks(sdk);
 * const allTasks = await tasks.getAll();
 * ```
 */
export interface TaskServiceModel {
  /**
   * Gets all tasks across folders with optional filtering
   * 
   * @param options - Query options including optional folderId, asTaskAdmin flag and pagination options
   * @returns Promise resolving to either an array of tasks NonPaginatedResponse<TaskGetResponse> or a PaginatedResponse<TaskGetResponse> when pagination options are used.
   * {@link TaskGetResponse}
   *  @example
   * ```typescript
   * // Standard array return
   * const allTasks = await tasks.getAll();
   *
   * // Get tasks within a specific folder
   * const folderTasks = await tasks.getAll({
   *   folderId: 123
   * });
   *
   * // Get tasks with admin permissions
   * // This fetches tasks across folders where the user has Task.View, Task.Edit and TaskAssignment.Create permissions
   * const adminTasks = await tasks.getAll({
   *   asTaskAdmin: true
   * });
   *
   * // Get tasks without admin permissions (default)
   * // This fetches tasks across folders where the user has Task.View and Task.Edit permissions
   * const userTasks = await tasks.getAll({
   *   asTaskAdmin: false
   * });
   *
   * // First page with pagination
   * const page1 = await tasks.getAll({ pageSize: 10 });
   *
   * // Navigate using cursor
   * if (page1.hasNextPage) {
   *   const page2 = await tasks.getAll({ cursor: page1.nextCursor });
   * }
   *
   * // Jump to specific page
   * const page5 = await tasks.getAll({
   *   jumpToPage: 5,
   *   pageSize: 10
   * });
   * ```
   */
  getAll<T extends TaskGetAllOptions = TaskGetAllOptions>(
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<TaskGetResponse>
      : NonPaginatedResponse<TaskGetResponse>
  >;

  /**
   * Gets tasks across the cases and folders the caller can work in, with optional filtering.
   *
   * Unlike `getAll`, a case role is enough to see a case's tasks; no folder permissions on tasks are needed.
   * Returns the unassigned tasks, the ones assigned to the caller or their groups, and the ones the caller
   * completed. Fails with an authorization error when the caller has access to no case or folder.
   *
   * @internal
   *
   * @param options - Query options including the asTaskAdmin flag and pagination options
   * @returns Promise resolving to tasks ({@link TaskGetResponse}) — a NonPaginatedResponse, or a PaginatedResponse when pagination options are used.
   *
   * @example
   * ```typescript
   * const caseTasks = await tasks.getAllForCaseApp();
   * ```
   *
   * @example Tasks of one case
   * ```typescript
   * // First, get the case instance with caseInstances.getAll()
   * const openTasks = await tasks.getAllForCaseApp({
   *   filter: "taskLinks/any(l: l/instanceId eq <caseInstanceId>) and status ne 'Completed'",
   *   expand: 'taskLinks',
   *   orderby: 'priority desc,createdTime desc,id desc',
   *   pageSize: 50
   * });
   * ```
   *
   * @example Tasks the caller can administer
   * ```typescript
   * // Includes tasks assigned to other people. Fails with an authorization error when the caller is not a task admin
   * const adminTasks = await tasks.getAllForCaseApp({ asTaskAdmin: true });
   * ```
   */
  getAllForCaseApp<T extends TaskGetAllForCaseAppOptions = TaskGetAllForCaseAppOptions>(
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<TaskGetResponse>
      : NonPaginatedResponse<TaskGetResponse>
  >;

  /**
   * Gets a task by ID
   * @param id - The ID of the task to retrieve
   * @param options - Optional query parameters including taskType for faster retrieval {@link TaskGetByIdOptions}
   * @param folderId - Optional folder ID (REQUIRED when options.taskType is provided)
   * @returns Promise resolving to the task
   * {@link TaskGetResponse}
   * @example
   * ```typescript
   * // Get a task by ID
   * const task = await tasks.getById(<taskId>);
   *
   * // Get a form task by ID
   * const formTask = await tasks.getById(<taskId>, {}, <folderId>);
   *
   * // Access form task properties
   * console.log(formTask.formLayout);
   *
   * // Get a document validation task by ID (faster with taskType provided in the options)
   * const dvTask = await tasks.getById(<taskId>, { taskType: TaskType.DocumentValidation }, <folderId>);
   * ```
   */
  getById(id: number, options?: TaskGetByIdOptions, folderId?: number): Promise<TaskGetResponse>;

  /**
   * Creates a new task. Pass `type: TaskType.QuickForm` (with `taskSchemaKey`
   * and `schema`) for a schema-first HITL task rendered in Action Center;
   * otherwise the default `TaskType.External` shape is used.
   *
   * For QuickForm, `schema` is registered under `taskSchemaKey` on first use and
   * reused (not updated) on subsequent calls with the same key, then the task is
   * created in the same call. Schema keys are unique per tenant.
   *
   * @param task - The task to create. Set `type` to select the task shape.
   * @param folderId - Required folder ID
   * @returns Promise resolving to the created {@link TaskCreateResponse}.
   * @example
   * ```typescript
   * import { TaskPriority, TaskType } from '@uipath/uipath-typescript';
   *
   * // External task (default)
   * await tasks.create({
   *   title: "My Task",
   *   priority: TaskPriority.Medium
   * }, <folderId>);
   *
   * // QuickForm task
   * await tasks.create({
   *   type: TaskType.QuickForm,
   *   title: "Approve invoice",
   *   taskSchemaKey: "8e4f2a91-3c7e-4d2b-9b5c-1a6f8d3e2c91",
   *   schema: {
   *     id: "8e4f2a91-3c7e-4d2b-9b5c-1a6f8d3e2c91",
   *     fields: [{ id: "invoice", type: "text", label: "Invoice", direction: "input" }],
   *     outcomes: [{ id: "approve", name: "Approve", type: "string", isPrimary: true }],
   *   },
   *   data: { invoice: "INV-1234" },
   * }, <folderId>);
   * ```
   */
  create(task: TaskCreateOptions, folderId: number): Promise<TaskCreateResponse>;

  /**
   * Assigns tasks to users
   * 
   * @param options - Single task assignment or array of task assignments
   * @returns Promise resolving to array of task assignment results
   * {@link TaskAssignmentResponse}
   * @example
   * ```typescript
   * // Assign a single task to a user by ID
   * const result = await tasks.assign({
   *   taskId: <taskId>,
   *   userId: <userId>
   * });
   *
   * // Or using instance method
   * const task = await tasks.getById(<taskId>);
   * const result = await task.assign({
   *   userId: <userId>
   * });
   *
   * // Assign a single task to a user by email
   * const result = await tasks.assign({
   *   taskId: <taskId>,
   *   userNameOrEmail: "user@example.com"
   * });
   *
   * // Assign multiple tasks
   * const result = await tasks.assign([
   *   { taskId: <taskId1>, userId: <userId> },
   *   { taskId: <taskId2>, userNameOrEmail: "user@example.com" }
   * ]);
   * ```
   *
   * @example Group assignment
   * ```typescript
   * import { TaskAssignmentCriteria } from '@uipath/uipath-typescript/tasks';
   *
   * // Assign to a directory group by userId + criteria — Action Center
   * // distributes the task across the group's members based on the criteria
   * const result = await tasks.assign({
   *   taskId: <taskId>,
   *   userId: <groupId>, // a DirectoryGroup id from tasks.getUsers()
   *   assignmentCriteria: TaskAssignmentCriteria.AllUsers
   * });
   *
   * // ...or identify the group by name instead of id
   * const result2 = await tasks.assign({
   *   taskId: <taskId>,
   *   userNameOrEmail: "<groupName>",
   *   assignmentCriteria: TaskAssignmentCriteria.AllUsers
   * });
   * ```
   */
  assign(options: TaskAssignmentOptions | TaskAssignmentOptions[]): Promise<OperationResponse<TaskAssignmentOptions[] | TaskAssignmentResponse[]>>;
  
  /**
   * Reassigns tasks to new users
   * 
   * @param options - Single task assignment or array of task assignments
   * @returns Promise resolving to array of task assignment results
   * {@link TaskAssignmentResponse}
   * @example
   * ```typescript
   * // Reassign a single task to a user by ID
   * const result = await tasks.reassign({
   *   taskId: <taskId>,
   *   userId: <userId>
   * });
   *
   * // Or using instance method
   * const task = await tasks.getById(<taskId>);
   * const result = await task.reassign({
   *   userId: <userId>
   * });
   *
   * // Reassign a single task to a user by email
   * const result = await tasks.reassign({
   *   taskId: <taskId>,
   *   userNameOrEmail: "user@example.com"
   * });
   *
   * // Reassign multiple tasks
   * const result = await tasks.reassign([
   *   { taskId: <taskId1>, userId: <userId> },
   *   { taskId: <taskId2>, userNameOrEmail: "user@example.com" }
   * ]);
   * ```
   *
   * @example Group reassignment
   * ```typescript
   * import { TaskAssignmentCriteria } from '@uipath/uipath-typescript/tasks';
   *
   * // Reassign to a directory group by userId + criteria
   * const result = await tasks.reassign({
   *   taskId: <taskId>,
   *   userId: <groupId>, // a DirectoryGroup id from tasks.getUsers()
   *   assignmentCriteria: TaskAssignmentCriteria.AllUsers
   * });
   *
   * // ...or identify the group by name instead of id
   * const result2 = await tasks.reassign({
   *   taskId: <taskId>,
   *   userNameOrEmail: "<groupName>",
   *   assignmentCriteria: TaskAssignmentCriteria.AllUsers
   * });
   * ```
   */
  reassign(options: TaskAssignmentOptions | TaskAssignmentOptions[]): Promise<OperationResponse<TaskAssignmentOptions[] | TaskAssignmentResponse[]>>;

  /**
   * Assigns unassigned tasks that belong to a case. A task that already has an assignee is reported
   * as failed; use `reassign` for it.
   *
   * The caller needs a case role that can edit tasks, and the same folder permissions on tasks as `assign`.
   *
   * @internal
   *
   * @param options - Single task assignment or array of task assignments. Give a group by its `userKey`
   * @returns Promise resolving to the requested assignments on success, or an array of {@link TaskAssignmentForCaseAppResponse} describing the ones that failed
   *
   * @example
   * ```typescript
   * // First, get the case's tasks with tasks.getAllForCaseApp()
   * const result = await tasks.assignForCaseApp({ taskId: <taskId>, userKey: '<userKey>' });
   * console.log(result.success);
   *
   * // Or using instance method
   * const { items } = await tasks.getAllForCaseApp();
   * await items[0].assignForCaseApp({ userNameOrEmail: 'user@example.com' });
   * ```
   *
   * @example Several tasks at once
   * ```typescript
   * await tasks.assignForCaseApp([
   *   { taskId: <taskId1>, userKey: '<userKey>' },
   *   { taskId: <taskId2>, userNameOrEmail: 'user@example.com' }
   * ]);
   * ```
   */
  assignForCaseApp(options: TaskAssignmentForCaseAppOptions | TaskAssignmentForCaseAppOptions[]): Promise<OperationResponse<TaskAssignmentForCaseAppOptions[] | TaskAssignmentForCaseAppResponse[]>>;
  
  /**
   * Unassigns tasks (removes current assignees)
   * 
   * @param taskId - Single task ID or array of task IDs to unassign
   * @returns Promise resolving to array of task assignment results
   * {@link TaskAssignmentResponse}
   * @example
   * ```typescript
   * // Unassign a single task
   * const result = await tasks.unassign(<taskId>);
   *
   * // Or using instance method
   * const task = await tasks.getById(<taskId>);
   * const result = await task.unassign();
   *
   * // Unassign multiple tasks
   * const result = await tasks.unassign([<taskId1>, <taskId2>, <taskId3>]);
   * ```
   */
  unassign(taskId: number | number[]): Promise<OperationResponse<{ taskId: number }[] | TaskAssignmentResponse[]>>;
  
  /**
   * Completes a task with the specified type and data
   *
   * @param options - The completion options including task type, taskId, data, and action
   * @param folderId - Required folder ID
   * @returns Promise resolving to completion result
   * {@link TaskCompleteOptions}
   * @example
   * ```typescript
   * // Complete an app task
   * await tasks.complete({
   *   type: TaskType.App,
   *   taskId: <taskId>,
   *   data: {},
   *   action: "submit"
   * }, <folderId>); // folderId is required
   *
   * // Complete an external task
   * await tasks.complete({
   *   type: TaskType.External,
   *   taskId: <taskId>
   * }, <folderId>); // folderId is required
   * ```
   */
  complete(
    options: TaskCompletionOptions,
    folderId: number
  ): Promise<OperationResponse<TaskCompletionOptions>>;

  /**
   * Gets task users (users, robots, groups etc) in the given folder who have Tasks.View and Tasks.Edit permissions
   * Returns a NonPaginatedResponse with data and totalCount when no pagination parameters are provided,
   * or a PaginatedResponse when any pagination parameter is provided
   * 
   * @param folderId - The folder ID to get task users from
   * @param options - Optional query and pagination parameters
   * @returns Promise resolving to either an array of task users NonPaginatedResponse<UserLoginInfo> or a PaginatedResponse<UserLoginInfo> when pagination options are used. 
   * {@link UserLoginInfo}
   * @example
   * ```typescript
   * // Get task users from a folder
   * const users = await tasks.getUsers(<folderId>);
   *
   * // Access user properties
   * console.log(users.items[0].name);
   * console.log(users.items[0].emailAddress);
   * ```
   */
  getUsers<T extends TaskGetUsersOptions = TaskGetUsersOptions>(
    folderId: number,
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<UserLoginInfo>
      : NonPaginatedResponse<UserLoginInfo>
  >;

  /**
   * Gets a task's data (form/task payload) and core metadata, by task id.
   *
   * Works for any task type (Form, App, External, etc.).
   *
   * @param id - The task id to fetch data for
   * @param options - Folder scope (folderId, folderKey, or folderPath)
   * @returns Promise resolving to {@link TaskDataGetResponse}
   * @example
   * ```typescript
   * const task = await tasks.getDataById(<taskId>, { folderId: <folderId> });
   * console.log(task.data);
   * ```
   */
  getDataById(id: number, options?: FolderScopedOptions): Promise<TaskDataGetResponse>;

  /**
   * Gets a task's data (form/task payload) and core metadata, by task key.
   *
   * Works for any task type (Form, App, External, etc.).
   *
   * @param key - The task key (GUID) to fetch data for
   * @param options - Folder scope (folderId, folderKey, or folderPath)
   * @returns Promise resolving to {@link TaskDataGetResponse}
   * @example
   * ```typescript
   * const task = await tasks.getDataByKey("<taskKey>", { folderId: <folderId> });
   * console.log(task.data);
   * ```
   */
  getDataByKey(key: string, options?: FolderScopedOptions): Promise<TaskDataGetResponse>;

  /**
   * Gets the schema a QuickForm task was created with.
   *
   * The key is the `taskSchemaKey` of a QuickForm task, returned by `getAll()`,
   * `getById()`, `getDataById()` and `getDataByKey()`.
   * The folder is only used to check task view permission; it does not have to
   * be the folder the schema was registered in.
   *
   * @param key - The schema key (a task's `taskSchemaKey`)
   * @param options - Folder scope (folderId, folderKey, or folderPath)
   * @returns Promise resolving to the schema as a {@link TaskSchemaGetResponse}
   * @example
   * ```typescript
   * const schema = await tasks.getSchemaByKey('<taskSchemaKey>', { folderId: <folderId> });
   * console.log(schema.name, schema.schema);
   * ```
   * @example
   * ```typescript
   * // Get the schema of a QuickForm task
   * const task = await tasks.getDataById(<taskId>, { folderId: <folderId> });
   * if (task.taskSchemaKey) {
   *   const schema = await tasks.getSchemaByKey(task.taskSchemaKey, { folderId: <folderId> });
   *   console.log(schema.name, schema.schema);
   * }
   * ```
   */
  getSchemaByKey(key: string, options?: FolderScopedOptions): Promise<TaskSchemaGetResponse>;

  /**
   * Gets the schema of a task: the fields it holds and the outcomes it can be completed with. Use it to render the task's form in your own UI.
   *
   * Supported for App tasks and QuickForm tasks. The `type` of the response tells which shape it has:
   * - `TaskType.App`: `schema` has `inputs` (read-only), `outputs` (filled in by the user), `inOuts` (pre-filled, editable) and `outcomes`. A property's `name` is its key in the task's `data`, and an outcome's `name` is the `action` to pass to `complete()`.
   * - `TaskType.QuickForm`: the schema the task was created with, same as `getSchemaByKey()` returns for the task's `taskSchemaKey`. Its `schema` body is returned as it was registered.
   *
   * An App task's schema is returned only to a caller who can view apps in the task's folder and whose token has the `Apps` or `Apps.Read` scope. Without them, or when the task's app is no longer deployed in that folder, the schema has no fields and no outcomes.
   *
   * Other task types have no schema here and return null. A Form task's form definition is the `formLayout` returned by `getById()`.
   *
   * The task's type and keys are looked up automatically (one extra read). When called on a task object returned by the SDK, they are already known, so no lookup happens.
   *
   * @param taskId - The task to get the schema for
   * @param options - Folder scope (folderId, folderKey, or folderPath)
   * @returns Promise resolving to a {@link TaskGetSchemaResponse}, or null when the task has no schema (task types other than App and QuickForm, or a task whose schema is not available).
   * @example
   * ```typescript
   * const result = await tasks.getSchema(<taskId>, { folderId: <folderId> });
   * ```
   *
   * @example Using the instance method
   * ```typescript
   * const task = await tasks.getById(<taskId>, {}, <folderId>);
   * const result = await task.getSchema();
   * ```
   *
   * @example Rendering and completing a task from its schema
   * ```typescript
   * import { TaskType } from '@uipath/uipath-typescript/tasks';
   *
   * const task = await tasks.getById(<taskId>, {}, <folderId>);
   * const result = await task.getSchema();
   *
   * if (result?.type === TaskType.App) {
   *   // Editable fields of an App task, with their current values
   *   const { outputs, inOuts, outcomes } = result.schema;
   *   const editable = [...inOuts, ...outputs].map((property) => ({
   *     name: property.name,
   *     type: property.type,
   *     required: property.required,
   *     value: task.data?.[property.name],
   *   }));
   *
   *   // Complete with one of the schema's outcomes (the schema has none when the caller cannot read it)
   *   if (outcomes.length > 0) {
   *     await task.complete({
   *       type: TaskType.App,
   *       data: { ...task.data, comment: "Looks good" },
   *       action: outcomes[0].name,
   *     });
   *   }
   * }
   *
   * if (result?.type === TaskType.QuickForm) {
   *   // The schema body, as registered when the task was created
   *   console.log(result.name, result.schema);
   * }
   * ```
   */
  getSchema(taskId: number, options?: FolderScopedOptions): Promise<TaskGetSchemaResponse | null>;

  /**
   * Saves a task's data (form/task payload), replacing the existing payload.
   *
   * Routes to the correct save endpoint by task type: Form and App tasks use their own endpoints, everything else uses the generic one. If `type` is not passed, it is looked up automatically (one extra read). When called on a task object returned by the SDK, the type is already known, so no lookup happens.
   *
   * @param taskId - The task to update
   * @param data - The task data to save (replaces the existing payload)
   * @param options - Task type plus folder scope (folderId, folderKey, or folderPath)
   * @returns Promise resolving once the save completes
   * @example
   * ```typescript
   * await tasks.saveData(<taskId>, { amount: 1200, approved: true }, { folderId: <folderId> });
   * ```
   *
   * @example With an explicit task type (routes to the type-specific endpoint)
   * ```typescript
   * import { TaskType } from '@uipath/uipath-typescript/tasks';
   * await tasks.saveData(<taskId>, { amount: 1200, approved: true }, { type: TaskType.Form, folderId: <folderId> });
   * ```
   */
  saveData(taskId: number, data: Record<string, unknown>, options?: TaskSaveDataOptions): Promise<void>;

  /**
   * Saves the tags on a task, replacing any existing tags.
   *
   * @param taskId - The task to tag
   * @param tags - The tags to set
   * @param options - Folder scope (folderId, folderKey, or folderPath)
   * @returns Promise resolving once the save completes
   * @example
   * ```typescript
   * await tasks.saveTags(<taskId>, [{ name: "priority", displayName: "Priority", displayValue: "High" }], { folderId: <folderId> });
   * ```
   */
  saveTags(taskId: number, tags: Tag[], options?: FolderScopedOptions): Promise<void>;

  /**
   * Edits a task's metadata (title, priority, catalog association, etc.).
   *
   * @param taskId - Id of the task to edit
   * @param options - Fields to change plus folder scope (folderId, folderKey, or folderPath)
   * @returns Promise resolving once the edit completes
   * @example
   * ```typescript
   * import { TaskPriority } from '@uipath/uipath-typescript/tasks';
   * await tasks.editMetadata(<taskId>, { title: "Review invoice", priority: TaskPriority.High, folderId: <folderId> });
   * ```
   */
  editMetadata(taskId: number, options?: TaskEditMetadataOptions): Promise<void>;

  /**
   * Gets the comments for a task.
   *
   * @param taskId - The task to list comments for
   * @param options - Folder scope (folderId, folderKey, or folderPath) plus query and pagination options
   * @returns Promise resolving to either a {@link NonPaginatedResponse} or {@link PaginatedResponse} of {@link TaskCommentGetResponse} items, paginated when pagination options are used.
   * @example
   * ```typescript
   * const comments = await tasks.getComments(<taskId>, { folderId: <folderId> });
   *
   * // Paginated
   * const page1 = await tasks.getComments(<taskId>, { folderId: <folderId>, pageSize: 20 });
   * if (page1.hasNextPage) {
   *   const page2 = await tasks.getComments(<taskId>, { folderId: <folderId>, cursor: page1.nextCursor });
   * }
   * ```
   */
  getComments<T extends TaskCommentGetByTaskIdOptions = TaskCommentGetByTaskIdOptions>(
    taskId: number,
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<TaskCommentGetResponse>
      : NonPaginatedResponse<TaskCommentGetResponse>
  >;

  /**
   * Creates a comment on a task.
   *
   * @param taskId - Id of the task the comment belongs to
   * @param text - Comment text (max 512 characters)
   * @param options - Folder scope (folderId, folderKey, or folderPath)
   * @returns Promise resolving to {@link TaskCommentGetResponse}
   * @example
   * ```typescript
   * const comment = await tasks.createComment(<taskId>, "Escalated", { folderId: <folderId> });
   * ```
   */
  createComment(taskId: number, text: string, options?: FolderScopedOptions): Promise<TaskCommentGetResponse>;
}

// Method interface that will be added to task objects
export interface TaskMethods {
  /**
   * Assigns this task to a user or users
   * 
   * @param options - Assignment options (requires at least one of: userId, userNameOrEmail)
   * @returns Promise resolving to task assignment results
   */
  assign(options: TaskAssignOptions): Promise<OperationResponse<TaskAssignmentOptions[] | TaskAssignmentResponse[]>>;

  /**
   * Reassigns this task to a new user
   * 
   * @param options - Assignment options (requires at least one of: userId, userNameOrEmail)
   * @returns Promise resolving to task assignment results
   */
  reassign(options: TaskAssignOptions): Promise<OperationResponse<TaskAssignmentOptions[] | TaskAssignmentResponse[]>>;

  /**
   * Assigns this task, which must belong to a case and have no assignee yet; use `reassign` otherwise.
   * The caller needs a case role that can edit tasks, and the same folder permissions on tasks as `assign`.
   *
   * @internal
   *
   * @param options - Assignment options (requires one of: userKey, userNameOrEmail). Give a group by its userKey
   * @returns Promise resolving to task assignment results
   */
  assignForCaseApp(options: TaskAssignForCaseAppOptions): Promise<OperationResponse<TaskAssignmentForCaseAppOptions[] | TaskAssignmentForCaseAppResponse[]>>;

  /**
   * Unassigns this task (removes current assignee)
   * 
   * @returns Promise resolving to task assignment results
   */
  unassign(): Promise<OperationResponse<{ taskId: number }[] | TaskAssignmentResponse[]>>;

  /**
   * Completes this task with optional data and action
   *
   * @param options - Completion options
   * @returns Promise resolving to completion result
   */
  complete(options: TaskCompleteOptions): Promise<OperationResponse<TaskCompletionOptions>>;

  /**
   * Gets this task's schema: the fields it holds and the outcomes it can be completed with.
   *
   * Supported for App tasks and QuickForm tasks; the `type` of the response tells which shape `schema` has.
   * An App task's schema has no fields and no outcomes when the caller cannot view apps in the task's folder, when the token lacks the `Apps` or `Apps.Read` scope, or when the task's app is no longer deployed there.
   * Other task types return null. A Form task's form definition is its `formLayout`, returned by `getById()`.
   *
   * @param options - Optional folder scope override (defaults to this task's folder)
   * @returns Promise resolving to a {@link TaskGetSchemaResponse}, or null when the task has no schema (task types other than App and QuickForm, or a task whose schema is not available).
   */
  getSchema(options?: FolderScopedOptions): Promise<TaskGetSchemaResponse | null>;

  /**
   * Saves this task's data (form/task payload), replacing the existing payload.
   *
   * @param data - The task data to save
   * @param options - Optional folder scope override (defaults to this task's folder)
   * @returns Promise resolving once the save completes
   */
  saveData(data: Record<string, unknown>, options?: FolderScopedOptions): Promise<void>;

  /**
   * Saves the tags on this task, replacing any existing tags.
   *
   * @param tags - The tags to set
   * @param options - Optional folder scope override (defaults to this task's folder)
   * @returns Promise resolving once the save completes
   */
  saveTags(tags: Tag[], options?: FolderScopedOptions): Promise<void>;

  /**
   * Edits this task's metadata (title, priority, catalog association, etc.).
   *
   * @param options - Fields to change plus optional folder scope override (defaults to this task's folder)
   * @returns Promise resolving once the edit completes
   */
  editMetadata(options?: TaskEditMetadataOptions): Promise<void>;

  /**
   * Gets the comments on this task.
   *
   * @param options - Optional folder scope override (defaults to this task's folder) plus query and pagination options
   * @returns Promise resolving to either a {@link NonPaginatedResponse} or {@link PaginatedResponse} of {@link TaskCommentGetResponse} items, paginated when pagination options are used.
   */
  getComments<T extends TaskCommentGetByTaskIdOptions = TaskCommentGetByTaskIdOptions>(
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<TaskCommentGetResponse>
      : NonPaginatedResponse<TaskCommentGetResponse>
  >;

  /**
   * Creates a comment on this task.
   *
   * @param text - Comment text (max 512 characters)
   * @param options - Optional folder scope override (defaults to this task's folder)
   * @returns Promise resolving to the created comment {@link TaskCommentGetResponse}
   */
  createComment(text: string, options?: FolderScopedOptions): Promise<TaskCommentGetResponse>;
}

// Combined types for task data with methods
export type TaskGetResponse = RawTaskGetResponse & TaskMethods;
export type TaskCreateResponse = RawTaskCreateResponse & TaskMethods;

/**
 * A task's data payload + core metadata, as returned by `getDataById` / `getDataByKey`.
 */
export interface TaskDataGetResponse extends RawTaskDataGetResponse {}

/**
 * A task comment as returned by the service.
 */
export interface TaskCommentGetResponse extends RawTaskCommentGetResponse {}

/**
 * Creates methods for a task
 * 
 * @param taskData - The task data (response from API)
 * @param service - The task service instance
 * @param bound - Calls that use what the task object already holds; without them the id-based service methods are used
 * @returns Object containing task methods
 */
function createTaskMethods(taskData: RawTaskGetResponse | RawTaskCreateResponse, service: TaskServiceModel, bound?: TaskBoundOperations): TaskMethods {
  return {
    async assign(options: TaskAssignOptions): Promise<OperationResponse<TaskAssignmentOptions[] | TaskAssignmentResponse[]>> {
      if (!taskData.id) throw new Error('Task ID is undefined');

      const criteria = options.assignmentCriteria !== undefined ? { assignmentCriteria: options.assignmentCriteria } : {};
      const assignmentOptions: TaskAssignmentOptions = 'userId' in options && options.userId !== undefined
        ? { taskId: taskData.id, userId: options.userId, ...criteria }
        : { taskId: taskData.id, userNameOrEmail: options.userNameOrEmail!, ...criteria };

      return service.assign(assignmentOptions);
    },
    
    async reassign(options: TaskAssignOptions): Promise<OperationResponse<TaskAssignmentOptions[] | TaskAssignmentResponse[]>> {
      if (!taskData.id) throw new Error('Task ID is undefined');

      const criteria = options.assignmentCriteria !== undefined ? { assignmentCriteria: options.assignmentCriteria } : {};
      const assignmentOptions: TaskAssignmentOptions = 'userId' in options && options.userId !== undefined
        ? { taskId: taskData.id, userId: options.userId, ...criteria }
        : { taskId: taskData.id, userNameOrEmail: options.userNameOrEmail!, ...criteria };

      return service.reassign(assignmentOptions);
    },

    async assignForCaseApp(options: TaskAssignForCaseAppOptions): Promise<OperationResponse<TaskAssignmentForCaseAppOptions[] | TaskAssignmentForCaseAppResponse[]>> {
      if (!taskData.id) throw new Error('Task ID is undefined');

      return service.assignForCaseApp({ ...options, taskId: taskData.id });
    },

    async unassign(): Promise<OperationResponse<{ taskId: number }[] | TaskAssignmentResponse[]>> {
      if (!taskData.id) throw new Error('Task ID is undefined');
      
      return service.unassign(taskData.id);
    },

    async complete(options: TaskCompleteOptions): Promise<OperationResponse<TaskCompletionOptions>> {
      if (!taskData.id) throw new Error('Task ID is undefined');
      const folderId = taskData.folderId;
      if (!folderId) throw new Error('Folder ID is required');

      return service.complete(
        {
          type: options.type,
          taskId: taskData.id,
          data: options.data,
          action: options.action
        } as TaskCompletionOptions,
        folderId
      );
    },

    async getSchema(options?: FolderScopedOptions): Promise<TaskGetSchemaResponse | null> {
      if (!taskData.id) throw new Error('Task ID is undefined');
      const folderOptions = resolveTaskFolder(options, taskData.folderId);
      // The task already knows its type and keys, so the bound call skips the lookup by id.
      return bound
        ? bound.getSchema({ id: taskData.id, type: taskData.type, key: taskData.key, taskSchemaKey: taskData.taskSchemaKey }, folderOptions)
        : service.getSchema(taskData.id, folderOptions);
    },

    async saveData(data: Record<string, unknown>, options?: FolderScopedOptions): Promise<void> {
      if (!taskData.id) throw new Error('Task ID is undefined');
      // Route by the task's own type so Form/App tasks hit their save endpoints.
      return service.saveData(taskData.id, data, resolveTaskFolder({ ...options, type: taskData.type }, taskData.folderId));
    },

    async saveTags(tags: Tag[], options?: FolderScopedOptions): Promise<void> {
      if (!taskData.id) throw new Error('Task ID is undefined');
      return service.saveTags(taskData.id, tags, resolveTaskFolder(options, taskData.folderId));
    },

    async editMetadata(options?: TaskEditMetadataOptions): Promise<void> {
      if (!taskData.id) throw new Error('Task ID is undefined');
      return service.editMetadata(taskData.id, resolveTaskFolder(options, taskData.folderId));
    },

    getComments<T extends TaskCommentGetByTaskIdOptions = TaskCommentGetByTaskIdOptions>(
      options?: T
    ): Promise<
      T extends HasPaginationOptions<T>
        ? PaginatedResponse<TaskCommentGetResponse>
        : NonPaginatedResponse<TaskCommentGetResponse>
    > {
      if (!taskData.id) throw new Error('Task ID is undefined');
      return service.getComments(taskData.id, resolveTaskFolder(options, taskData.folderId));
    },

    async createComment(text: string, options?: FolderScopedOptions): Promise<TaskCommentGetResponse> {
      if (!taskData.id) throw new Error('Task ID is undefined');
      return service.createComment(taskData.id, text, resolveTaskFolder(options, taskData.folderId));
    }
  };
}

/**
 * Defaults folder scope to the task's own folder when the caller did not specify one.
 */
function resolveTaskFolder<T extends FolderScopedOptions>(options: T | undefined, folderId: number): T {
  if (options && (options.folderId !== undefined || options.folderKey !== undefined || options.folderPath !== undefined)) {
    return options;
  }
  return { ...options, folderId } as T;
}

/**
 * Creates an actionable task by combining API task data with operational methods.
 * 
 * @param taskData - The task data from API
 * @param service - The task service instance
 * @param bound - Calls that use what the task object already holds (the service supplies them)
 * @returns A task object with added methods
 */
export function createTaskWithMethods(
  taskData: RawTaskGetResponse | RawTaskCreateResponse, 
  service: TaskServiceModel,
  bound?: TaskBoundOperations
): TaskGetResponse | TaskCreateResponse {
  const methods = createTaskMethods(taskData, service, bound);
  return Object.assign({}, taskData, methods) as TaskGetResponse | TaskCreateResponse;
} 